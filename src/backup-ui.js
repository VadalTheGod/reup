// Kopia zapasowa: zapis i wczytanie (interfejs).
import { $, hooks } from "./dom.js";
import { SNOOZE_DAYS, backupAgeText, needsBackupReminder, reminderText } from "./backup.js";
import * as store from "./db.js";
import { buildManifest, backupFileName, validateManifest, planImport, progressPatch } from "./backup.js";
import JSZip from "jszip";
import { sha256Hex } from "./hash.js";
import { mergeHardWords, normalizeQuizSettings } from "./quiz.js";
import { clampSize } from "./appearance.js";
import { S } from "./state.js";
import { setAppearance } from "./appearance-ui.js";
import { toast } from "./dom.js";
import { APP_VERSION } from "./env.js";
import { saveQuiz } from "./gate.js";
import { addBookFromBuffer, ensureHashes, getPending, renderLibrary, setPending } from "./library.js";
import { refreshSettings } from "./settings.js";

/* ---------- ustawienia: kopia zapasowa, ochrona danych, licencje ---------- */
export const MB = (bytes) => (bytes / 1048576).toFixed(bytes > 10485760 ? 0 : 1);

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

export async function exportBackup(kind) {
  try {
    await ensureHashes();
    const books = await store.listBooks();
    if (!books.length) { toast("Biblioteka jest pusta — nie ma czego zapisać."); return; }
    const manifest = buildManifest(books, { fontSize: S.appearance.size, appearance: S.appearance, quiz: S.quizSettings }, kind, { appVersion: APP_VERSION, hardWords: S.hardWords });
    if (kind === "light") {
      if (!(await deliverBackup(new Blob([JSON.stringify(manifest, null, 1)], { type: "application/json" }), backupFileName("light"), "light"))) return;
    } else {
      const total = books.reduce((n, b) => n + (b.size || 0), 0);
      if (total > 150 * 1048576 && !confirm(`Kopia pełna będzie miała ok. ${MB(total)} MB. Na telefonie może zabraknąć pamięci. Kontynuować?`)) return;
      const zip = new JSZip();
      zip.file("manifest.json", JSON.stringify(manifest, null, 1));
      for (const b of manifest.books) {
        const local = books.find((x) => x.hash === b.hash);
        zip.file(b.file, await store.getBookData(local.id));
      }
      if (!(await deliverBackup(await zip.generateAsync({ type: "blob", compression: "STORE" }), backupFileName("full"), "full"))) return;   // EPUB jest już skompresowany
    }
  } catch (error) {
    console.error(error);
    toast(error?.name === "QuotaExceededError" ? "Brak miejsca na urządzeniu." : "Nie udało się zapisać kopii zapasowej.", true);
  }
}

export async function importBackup(file) {
  if (!file) return;
  try {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const isZip = head[0] === 0x50 && head[1] === 0x4b;
    let zip = null, manifest;
    if (isZip) {
      zip = await JSZip.loadAsync(file);
      const mf = zip.file("manifest.json");
      if (!mf) throw new Error("brak manifest.json");
      manifest = JSON.parse(await mf.async("string"));
    } else manifest = JSON.parse(await file.text());
    validateManifest(manifest);

    await ensureHashes();
    const plan = planImport(await store.listBooks(), manifest.books);
    let added = 0, skipped = 0;
    for (const u of plan.update) await store.updateBook(u.id, progressPatch(u.bk));
    for (const bk of plan.add) {
      const entry = zip?.file(bk.file);
      if (!entry) { skipped++; continue; }
      const buf = await entry.async("arraybuffer");
      if ((await sha256Hex(buf)) !== bk.hash) { skipped++; continue; }            // uszkodzony plik w kopii
      const r = await addBookFromBuffer(buf, bk.fileName || `${bk.hash}.epub`, buf.byteLength);
      if (r.status === "added") { await store.updateBook(r.id, { ...progressPatch(bk), addedAt: bk.addedAt || Date.now() }); added++; }
    }
    if (plan.pending.length) {
      const pending = await getPending();
      for (const bk of plan.pending) pending[bk.hash] = { hash: bk.hash, title: bk.title, author: bk.author, ...progressPatch(bk) };
      await setPending(pending);
    }
    let hardAdded = 0;
    if (Array.isArray(manifest.hardWords) && manifest.hardWords.length) {           // trudne słówka: suma po haśle
      const merged = mergeHardWords(S.hardWords, manifest.hardWords);
      hardAdded = merged.added;
      if (merged.added || merged.updated) { await store.putHardWords(merged.words); S.hardWords = merged.words; }
    }
    if (manifest.settings?.quiz) { S.quizSettings = normalizeQuizSettings({ ...manifest.settings.quiz, lastPassedAt: S.quizSettings.lastPassedAt }); await saveQuiz(); }
    if (manifest.settings?.appearance) setAppearance(manifest.settings.appearance, { resize: true });
    else if (Number.isFinite(manifest.settings?.fontSize)) setAppearance({ size: clampSize(manifest.settings.fontSize) });
    await renderLibrary();
    await refreshSettings();
    toast(`Wczytano kopię: nowe książki ${added}, zaktualizowany postęp ${plan.update.length}, czeka na książki ${plan.pending.length}.${hardAdded ? ` Trudne słówka: +${hardAdded}.` : ""}${skipped ? ` Pominięto uszkodzone: ${skipped}.` : ""}`);
  } catch (error) {
    console.error(error);
    toast("Nie udało się wczytać kopii zapasowej.", true);
  }
}

/* ---------- bezpieczeństwo danych: udostępnianie, status i przypomnienie o kopii ---------- */
const DAY = 86400e3;
const persist = (key, value) => store.setSetting(key, value).catch((e) => console.warn("Zapis ustawienia", key, e));

/** Czy system pozwala udostępniać pliki (menu „Udostępnij”: Dysk Google, e-mail, komunikatory). */
export function shareSupported() {
  try { return typeof navigator.share === "function" && !!navigator.canShare?.({ files: [new File(["x"], "t.json", { type: "application/json" })] }); }
  catch { return false; }
}
const effectiveTarget = () => (S.backupTarget === "download" || !shareSupported() ? "download" : "share");

async function markBackupDone(kind, via) {
  S.lastBackup = { at: Date.now(), kind, via };
  S.backupSnoozeUntil = 0;
  await persist("lastBackup", S.lastBackup); await persist("backupSnoozeUntil", 0);
  refreshBackupStatus(); updateBackupBanner();
}

/** Oddaje gotową kopię użytkownikowi: udostępnienie (jeśli wybrane i możliwe) albo zapis w Pobranych. true = kopia zapisana/udostępniona. */
async function deliverBackup(blob, name, kind) {
  if (effectiveTarget() === "share") {
    try {
      await navigator.share({ files: [new File([blob], name, { type: blob.type || "application/octet-stream" })], title: "Kopia zapasowa REUP" });
      await markBackupDone(kind, "share"); toast("Kopia zapasowa została udostępniona."); return true;
    } catch (e) {
      if (e?.name === "AbortError") { toast("Anulowano udostępnianie kopii."); return false; }     // użytkownik zamknął okno — to nie błąd
      console.warn("Udostępnianie kopii nie zadziałało", e);
      toast("Udostępnianie nie zadziałało — zapisuję plik w folderze Pobrane.");
    }
  }
  downloadBlob(blob, name);
  await markBackupDone(kind, "download");
  toast("Zapisano kopię zapasową (sprawdź folder Pobrane).");
  return true;
}

export function refreshBackupStatus() {
  const note = $("backup-status");
  if (!note) return;
  const rem = needsBackupReminder({ now: Date.now(), lastBackupAt: S.lastBackup?.at || 0, snoozeUntil: 0, oldestDataAt: 1, hasData: true });
  note.textContent = `Ostatnia kopia: ${backupAgeText(S.lastBackup)}.${rem && !S.lastBackup ? " Zapisz kopię, bo dane są tylko na tym telefonie." : rem ? " Warto zapisać nową." : ""}`;
  note.classList.toggle("warn", !S.lastBackup || !!rem);
}

export function fillBackupTarget() {
  const sel = $("backup-target");
  if (!sel) return;
  const can = shareSupported();
  const options = can ? [["share", "Udostępnij (Dysk Google, e-mail, komunikator…)"], ["download", "Zapisz w folderze Pobrane"]] : [["download", "Zapisz w folderze Pobrane"]];
  sel.replaceChildren(...options.map(([v, label]) => { const o = document.createElement("option"); o.value = v; o.textContent = label; return o; }));
  sel.value = effectiveTarget();
  sel.disabled = !can;
}

/** Przypomnienie w bibliotece: tylko gdy są dane, a kopii nie było/jest stara, i nie wyciszono. */
export async function updateBackupBanner() {
  const box = $("backup-banner");
  if (!box) return;
  const books = await store.listBooks().catch(() => []);
  const dates = [...books.map((b) => b.addedAt), ...S.hardWords.map((w) => w.addedAt)].filter((t) => Number.isFinite(t) && t > 0);
  const rem = needsBackupReminder({ now: Date.now(), lastBackupAt: S.lastBackup?.at || 0, snoozeUntil: S.backupSnoozeUntil || 0, oldestDataAt: dates.length ? Math.min(...dates) : 0, hasData: books.length > 0 || S.hardWords.length > 0 });
  box.classList.toggle("hidden", !rem);
  if (rem) $("backup-banner-text").textContent = reminderText(rem);
}

hooks.afterLibraryRender = updateBackupBanner;
$("backup-banner-save").addEventListener("click", () => exportBackup("light"));
$("backup-banner-later").addEventListener("click", async () => {
  $("backup-banner").classList.add("hidden");                       // najpierw reakcja na ekranie, potem zapis
  S.backupSnoozeUntil = Date.now() + SNOOZE_DAYS * DAY;
  await persist("backupSnoozeUntil", S.backupSnoozeUntil);
});
$("backup-target").addEventListener("change", async (e) => { S.backupTarget = e.target.value; await persist("backupTarget", S.backupTarget); });
