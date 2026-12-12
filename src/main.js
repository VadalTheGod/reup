// Punkt wejścia: podpięcie zdarzeń i start aplikacji.
import { installErrorLogging, loadErrorLog } from "./diagnostics-ui.js";
import "./style.css";
import { normalizeQuizSettings, normalizeHardWord } from "./quiz.js";
import * as store from "./db.js";
import { normalizeAppearance } from "./appearance.js";
import { registerOffline } from "./offline.js";
import { S } from "./state.js";
import { applyAppearance, closeAppearance, hideAppearance, showAppearance } from "./appearance-ui.js";
import { exportBackup, importBackup } from "./backup-ui.js";
import { $, toast } from "./dom.js";
import { dict, touchQuery } from "./env.js";
import { answerGate, askNext, cancelGate, refreshQuizInfo, refreshQuizSettings, saveQuiz } from "./gate.js";
import { closeHard, hideHard, renderHardList } from "./hardwords.js";
import { replaceLayer } from "./layers.js";
import { ensureHashes, importBook, renderLibrary } from "./library.js";
import { changeFont, closeReader, leaveFullscreen, toggleChrome } from "./reader.js";
import { closeSettings, hideSettings, loadLicenses, openSettings, refreshSettings } from "./settings.js";
import { closeToc, jumpToPercent, showToc } from "./toc-ui.js";
import { hidePopover, updateDictStatus } from "./translation.js";
import { acquireWake, releaseWake } from "./wakelock.js";

/* ---------- zdarzenia ---------- */
$("add-book").addEventListener("click", () => $("file-input").click());

$("empty-add").addEventListener("click", () => $("file-input").click());

$("file-input").addEventListener("change", async (e) => { await importBook(e.target.files?.[0]); e.target.value = ""; });

$("back-library").addEventListener("click", () => closeReader());

$("prev-page").addEventListener("click", () => S.rendition?.prev());

$("next-page").addEventListener("click", () => S.rendition?.next());

$("font-up").addEventListener("click", () => changeFont(10));

$("font-down").addEventListener("click", () => changeFont(-10));

$("close-translation").addEventListener("click", () => hidePopover());

// bezpieczne miejsce na przywołanie paska: stopka z postępem (poza tekstem). Bez pasków suwak jest nieaktywny, więc dotknięcie stopki przełącza pasek
document.querySelector(".reader-footer").addEventListener("click", () => { if (document.body.classList.contains("immersive")) toggleChrome(); });

$("open-toc").addEventListener("click", showToc);

$("close-toc").addEventListener("click", closeToc);

$("toc-sheet").addEventListener("click", (e) => { if (e.target.id === "toc-sheet") closeToc(); });

$("open-appearance").addEventListener("click", showAppearance);

$("settings-appearance").addEventListener("click", () => { hideSettings(); $("appearance-sheet").classList.remove("hidden"); replaceLayer("settings", "appearance", hideAppearance); });

$("close-appearance").addEventListener("click", closeAppearance);

$("open-hard").addEventListener("click", () => { hideSettings(); renderHardList(); $("hard-sheet").classList.remove("hidden"); replaceLayer("settings", "hard", hideHard); });

$("close-hard").addEventListener("click", closeHard);

$("hard-sheet").addEventListener("click", (e) => { if (e.target.id === "hard-sheet") closeHard(); });

$("gate-cancel").addEventListener("click", cancelGate);

$("gate-idk").addEventListener("click", () => answerGate(null));

$("gate-next").addEventListener("click", () => { if (S.gate) askNext(false); });

$("quiz-enabled").addEventListener("change", (e) => { S.quizSettings = { ...S.quizSettings, enabled: e.target.checked }; saveQuiz(); refreshQuizSettings(); });

$("quiz-questions").addEventListener("change", (e) => { S.quizSettings = normalizeQuizSettings({ ...S.quizSettings, questions: Number(e.target.value) }); saveQuiz(); });

$("quiz-interval").addEventListener("change", (e) => { S.quizSettings = normalizeQuizSettings({ ...S.quizSettings, interval: e.target.value }); saveQuiz(); });

$("quiz-difficulty").addEventListener("change", (e) => { S.quizSettings = normalizeQuizSettings({ ...S.quizSettings, difficulty: e.target.value }); saveQuiz(); refreshQuizInfo(); });

$("progress-slider").addEventListener("input", (e) => { $("progress-label").textContent = `${e.target.value}% książki`; e.target.style.setProperty("--p", `${e.target.value}%`); });

$("progress-slider").addEventListener("change", (e) => jumpToPercent(Number(e.target.value)));

$("pref-wake").addEventListener("change", async (e) => { S.wakePref = e.target.checked; await store.setSetting("wakeLock", S.wakePref); if (S.wakePref) acquireWake(); else releaseWake(); });

$("open-settings").addEventListener("click", openSettings);

$("close-settings").addEventListener("click", closeSettings);

$("settings-sheet").addEventListener("click", (e) => { if (e.target.id === "settings-sheet") closeSettings(); });

$("backup-light").addEventListener("click", () => exportBackup("light"));

$("backup-full").addEventListener("click", () => exportBackup("full"));

$("backup-restore").addEventListener("click", () => $("backup-input").click());

$("backup-input").addEventListener("change", async (e) => { await importBackup(e.target.files?.[0]); e.target.value = ""; });

$("persist-request").addEventListener("click", async () => { const ok = await navigator.storage.persist().catch(() => false); toast(ok ? "Przeglądarka będzie trwale przechowywać dane." : "Przeglądarka nie zgodziła się na trwałe przechowywanie."); await refreshSettings(); });

$("show-licenses").addEventListener("click", async () => { const box = $("licenses"); if (box.classList.contains("hidden")) { await dict.load(); await loadLicenses(); } box.classList.toggle("hidden"); });

window.addEventListener("resize", (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => S.rendition?.resize?.(), 250); }; })());   // obrót ekranu / zmiana rozmiaru

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { if (S.gate) cancelGate(); hidePopover(); closeSettings(); closeToc(); closeAppearance(); closeHard(); }
  if (!S.rendition || $("reader-view").classList.contains("hidden")) return;
  if (e.key === "ArrowLeft") S.rendition.prev();
  if (e.key === "ArrowRight") S.rendition.next();
});

$("pref-fullscreen").addEventListener("change", async (e) => { S.fullscreenPref = e.target.checked; await store.setSetting("fullscreen", S.fullscreenPref); if (!S.fullscreenPref) leaveFullscreen(); });

/* ---------- start ---------- */
function showUpdateBanner(apply) {
  $("update-banner").classList.remove("hidden");
  $("update-reload").onclick = apply;
}

(async function init() {
  installErrorLogging();                                  // od razu: błędy z całego startu trafiają do dziennika diagnostycznego
  const syncTouch = () => document.body.classList.toggle("touch-reading", touchQuery.matches);
  syncTouch();
  touchQuery.addEventListener?.("change", syncTouch);
  try {
    const saved = await store.getSetting("appearance", null);
    const legacySize = Number(await store.getSetting("fontSize", 100)) || 100;      // wersje 0.1–0.3 zapisywały tylko rozmiar
    S.appearance = normalizeAppearance(saved || { size: legacySize });
  } catch { /* domyślny wygląd */ }
  applyAppearance();
  await loadErrorLog();
  try {                                                   // kopia zapasowa: ostatni zapis, wyciszenie przypomnienia, wybrany sposób zapisu
    S.lastBackup = await store.getSetting("lastBackup", null);
    S.backupSnoozeUntil = Number(await store.getSetting("backupSnoozeUntil", 0)) || 0;
    S.backupTarget = await store.getSetting("backupTarget", null);
  } catch (e) { console.warn("Ustawienia kopii zapasowej", e); }
  try { S.quizSettings = normalizeQuizSettings(await store.getSetting("quiz", null)); S.hardWords = (await store.listHardWords()).map(normalizeHardWord).filter(Boolean); } catch (e) { console.warn("Rozgrzewka: wczytanie ustawień", e); }
  try { S.wakePref = (await store.getSetting("wakeLock", true)) !== false; } catch { /* domyślnie włączony */ }
  try { S.fullscreenPref = (await store.getSetting("fullscreen", true)) !== false; } catch { /* domyślnie włączony */ }
  await renderLibrary().catch((e) => { console.error(e); toast("Nie udało się odczytać biblioteki z tej przeglądarki.", true); });
  navigator.storage?.persist?.().catch(() => {});
  setTimeout(() => ensureHashes().catch((e) => console.warn("Odciski książek", e)), 1500);     // w tle, po starcie
  await dict.load().then(updateDictStatus);   // wczytane od razu, więc trafia też do cache offline
  if (import.meta.env.PROD) {
    registerOffline({ extraUrls: ["dictionary/krumeto.json", "dictionary/own.json", "manifest.webmanifest"], onUpdate: showUpdateBanner })
      .catch((e) => console.warn("Tryb offline niedostępny", e));
  }
})();
