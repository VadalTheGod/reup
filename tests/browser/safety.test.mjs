// v0.5.3: bezpieczeństwo danych (udostępnianie kopii, status, przypomnienie) i ekran diagnostyczny. Emulowany Android (Pixel 7).
import assert from "node:assert/strict";
import { start, devices } from "./harness.mjs";
import { buildSampleEpub } from "../helpers/make-epub.mjs";

const { origin, browser, step, newPage, finish } = await start();
const pixel = devices["Pixel 7"], epub = buildSampleEpub(), DAY = 86400e3;

// atrapa systemowego „Udostępnij”: zapisuje wywołania; tryb ustawiany w window.__share.mode (ok | abort | fail)
const SHARE_MOCK = () => {
  window.__share = { mode: "ok", calls: [] };
  Object.defineProperty(navigator, "canShare", { configurable: true, value: (d) => !!(d && d.files && d.files.length) });
  Object.defineProperty(navigator, "share", { configurable: true, value: async (d) => {
    window.__share.calls.push({ name: d.files[0].name, type: d.files[0].type, size: d.files[0].size, title: d.title });
    if (window.__share.mode === "abort") throw new DOMException("anulowano", "AbortError");
    if (window.__share.mode === "fail") throw new DOMException("zabronione", "NotAllowedError");
  } });
};
const idbGet = (pg, store, key) => pg.evaluate(async ([st, k]) => {
  const db = await new Promise((res) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); });
  const v = await new Promise((res) => { const r = db.transaction(st).objectStore(st).get(k); r.onsuccess = () => res(r.result); }); db.close(); return v;
}, [store, key]);
const idbMutate = (pg, code) => pg.evaluate(async (c) => {                           // uruchamia kod z dostępem do otwartej bazy (zapis ręczny, jak po latach używania)
  const db = await new Promise((res) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); });
  await new Function("db", `return (async () => { ${c} })()`)(db); db.close();
}, code);
const openSettings = async (pg) => { await pg.click("#open-settings"); await pg.waitForSelector("#settings-sheet:not(.hidden)"); await pg.waitForFunction(() => document.getElementById("backup-status").textContent.length > 5); };
const closeSettings = async (pg) => { await pg.click("#close-settings"); await pg.waitForSelector("#settings-sheet.hidden", { state: "attached" }); };
const fresh = async (ctxOpts, mock) => {
  const ctx = await browser.newContext({ ...pixel, ...ctxOpts });
  if (mock) await ctx.addInitScript(SHARE_MOCK);
  const pg = await newPage(ctx); await pg.goto(origin + "/");
  await pg.setInputFiles("#file-input", { name: "s.epub", mimeType: "application/epub+zip", buffer: epub });
  await pg.waitForSelector(".book-card");
  return { ctx, pg };
};
const toastText = (pg) => pg.textContent("#toast");

/* ---------- bez systemowego „Udostępnij” (np. komputer): zapis w Pobranych ---------- */
const A = await fresh({}, false);
await step("bez „Udostępnij”: status „nigdy” (ostrzeżenie), jedyna opcja to zapis w Pobranych, a zapis działa i aktualizuje status", async () => {
  const pg = A.pg; await openSettings(pg);
  assert.equal(await pg.textContent("#backup-status"), "Ostatnia kopia: nigdy. Zapisz kopię, bo dane są tylko na tym telefonie.");
  assert.ok(await pg.locator("#backup-status.warn").count());
  assert.deepEqual(await pg.locator("#backup-target option").allTextContents(), ["Zapisz w folderze Pobrane"]);
  assert.equal(await pg.isDisabled("#backup-target"), true);
  const [dl] = await Promise.all([pg.waitForEvent("download"), pg.click("#backup-light")]);
  assert.match(dl.suggestedFilename(), /^reup-kopia-lekka-\d{4}-\d\d-\d\d\.json$/);
  await pg.waitForFunction(() => /dziś \(lekka, zapisana w Pobranych\)/.test(document.getElementById("backup-status").textContent));
  assert.equal(await pg.locator("#backup-status.warn").count(), 0);
  assert.deepEqual(await idbGet(pg, "settings", "lastBackup").then((r) => [r.value.kind, r.value.via]), ["light", "download"]);
});

/* ---------- z systemowym „Udostępnij” ---------- */
const B = await fresh({}, true);
await step("z „Udostępnij”: dwie opcje, domyślnie udostępnianie; anulowanie nie liczy się jako kopia", async () => {
  const pg = B.pg; await openSettings(pg);
  assert.deepEqual(await pg.locator("#backup-target option").allTextContents(), ["Udostępnij (Dysk Google, e-mail, komunikator…)", "Zapisz w folderze Pobrane"]);
  assert.equal(await pg.inputValue("#backup-target"), "share");
  await pg.evaluate(() => { window.__share.mode = "abort"; });
  await pg.click("#backup-light");
  await pg.waitForFunction(() => /Anulowano udostępnianie/.test(document.getElementById("toast").textContent));
  assert.equal(await idbGet(pg, "settings", "lastBackup"), undefined, "anulowanie nie zapisuje kopii");
  assert.match(await pg.textContent("#backup-status"), /nigdy/);
});
await step("udostępnianie nie zadziałało (np. brak zgody systemu): plik zapisuje się w Pobranych", async () => {
  const pg = B.pg;
  await pg.evaluate(() => { window.__share.mode = "fail"; });
  const [dl] = await Promise.all([pg.waitForEvent("download"), pg.click("#backup-light")]);
  assert.match(dl.suggestedFilename(), /^reup-kopia-lekka-/);
  await pg.waitForFunction(() => /dziś \(lekka, zapisana w Pobranych\)/.test(document.getElementById("backup-status").textContent));
});
await step("udostępnianie działa: plik o poprawnej nazwie i typie trafia do menu systemowego, status „udostępniona”", async () => {
  const pg = B.pg;
  await pg.evaluate(() => { window.__share.mode = "ok"; window.__share.calls.length = 0; });
  await pg.click("#backup-light");
  await pg.waitForFunction(() => /dziś \(lekka, udostępniona\)/.test(document.getElementById("backup-status").textContent));
  const calls = await pg.evaluate(() => window.__share.calls);
  assert.equal(calls.length, 1); assert.match(calls[0].name, /^reup-kopia-lekka-\d{4}-\d\d-\d\d\.json$/); assert.equal(calls[0].type, "application/json"); assert.ok(calls[0].size > 100); assert.equal(calls[0].title, "Kopia zapasowa REUP");
  assert.match(await toastText(pg), /udostępniona/);
  assert.deepEqual(await idbGet(pg, "settings", "lastBackup").then((r) => [r.value.kind, r.value.via]), ["light", "share"]);
});
await step("wybrany sposób zapisu jest zapamiętany po odświeżeniu", async () => {
  const pg = B.pg;
  await pg.selectOption("#backup-target", "download");
  await closeSettings(pg); await pg.reload(); await pg.waitForSelector(".book-card"); await openSettings(pg);
  assert.equal(await pg.inputValue("#backup-target"), "download");
  const [dl] = await Promise.all([pg.waitForEvent("download"), pg.click("#backup-light")]);                // „zapisz w Pobranych” omija udostępnianie
  assert.match(dl.suggestedFilename(), /^reup-kopia-lekka-/);
  assert.equal(await pg.evaluate(() => window.__share.calls.length), 0);
  await pg.selectOption("#backup-target", "share");
});

/* ---------- przypomnienie w bibliotece ---------- */
const C = await fresh({}, true);
await step("świeże dane (młodsze niż 7 dni): bez przypomnienia", async () => {
  assert.ok(await C.pg.locator("#backup-banner.hidden").count());
});
await step("dane starsze niż 7 dni i brak kopii: przypomnienie; „Później” wycisza na 7 dni (także po odświeżeniu)", async () => {
  const pg = C.pg;
  await idbMutate(pg, `const tx = db.transaction("books", "readwrite"); const all = await new Promise((r) => { const q = tx.objectStore("books").getAll(); q.onsuccess = () => r(q.result); }); for (const b of all) { b.addedAt = Date.now() - 10 * ${DAY}; tx.objectStore("books").put(b); } await new Promise((r) => { tx.oncomplete = r; });`);
  await pg.reload(); await pg.waitForSelector(".book-card");
  await pg.waitForSelector("#backup-banner:not(.hidden)");
  assert.match(await pg.textContent("#backup-banner-text"), /Nie masz jeszcze kopii zapasowej/);
  await pg.click("#backup-banner-later");
  assert.ok(await pg.locator("#backup-banner.hidden").count());
  const snooze = (await idbGet(pg, "settings", "backupSnoozeUntil")).value;
  assert.ok(snooze > Date.now() + 6 * DAY && snooze < Date.now() + 8 * DAY, `wyciszenie na ok. 7 dni (${Math.round((snooze - Date.now()) / DAY)})`);
  await pg.reload(); await pg.waitForSelector(".book-card"); await pg.waitForTimeout(500);
  assert.ok(await pg.locator("#backup-banner.hidden").count(), "po odświeżeniu nadal wyciszone");
});
await step("po wyciszeniu przypomnienie wraca; „Zapisz kopię” zapisuje kopię i chowa przypomnienie na stałe", async () => {
  const pg = C.pg;
  await idbMutate(pg, `db.transaction("settings", "readwrite").objectStore("settings").put({ key: "backupSnoozeUntil", value: Date.now() - 1000 });`);
  await pg.reload(); await pg.waitForSelector("#backup-banner:not(.hidden)");
  await pg.evaluate(() => { window.__share.calls.length = 0; });
  await pg.click("#backup-banner-save");
  await pg.waitForSelector("#backup-banner.hidden", { state: "attached" });
  assert.equal(await pg.evaluate(() => window.__share.calls.length), 1);
  await pg.reload(); await pg.waitForSelector(".book-card"); await pg.waitForTimeout(500);
  assert.ok(await pg.locator("#backup-banner.hidden").count());
});
await step("stara kopia (40 dni): przypomnienie z liczbą dni i ostrzeżenie w ustawieniach", async () => {
  const pg = C.pg;
  await idbMutate(pg, `db.transaction("settings", "readwrite").objectStore("settings").put({ key: "lastBackup", value: { at: Date.now() - 40 * ${DAY}, kind: "light", via: "share" } });`);
  await pg.reload(); await pg.waitForSelector("#backup-banner:not(.hidden)");
  assert.match(await pg.textContent("#backup-banner-text"), /sprzed 40 dni/);
  await openSettings(pg);
  assert.match(await pg.textContent("#backup-status"), /Ostatnia kopia: 1 miesiąc temu \(lekka, udostępniona\)\. Warto zapisać nową\./);
});

/* ---------- ekran diagnostyczny ---------- */
const D = await fresh({ permissions: ["clipboard-read", "clipboard-write"] }, false);
await step("diagnostyka: raport z liczbami i stanem słownika, bez tytułów książek", async () => {
  const pg = D.pg; await openSettings(pg);
  assert.ok(await pg.locator("#diag-text.hidden").count());
  await pg.click("#diag-show");
  await pg.waitForSelector("#diag-text:not(.hidden)");
  const t = await pg.inputValue("#diag-text");
  for (const part of [/REUP \S+ — informacje diagnostyczne/, /Książek: 1, plików: 1, okładek: \d, trudnych słówek: 0/, /Baza IndexedDB: wersja 4/, /Krumeto: ready/, /Baza własna: ready/, /Pula Rozgrzewki: \d/, /Ostatnia kopia zapasowa: nigdy/, /Ostatnie błędy \(0\)/, /nie zawiera tytułów książek/, /dotyk: tak/]) assert.match(t, part);
  assert.ok(!t.includes("Sample Book") && !t.includes("Test Author"), "raport nie zawiera tytułu ani autora");
  assert.equal(await pg.textContent("#diag-show"), "Ukryj informacje diagnostyczne");
});
await step("diagnostyka: błędy trafiają do dziennika, przetrwają odświeżenie, a „Kopiuj” i „Wyczyść” działają", async () => {
  const pg = D.pg;
  await pg.evaluate(() => { window.dispatchEvent(new ErrorEvent("error", { message: "Testowy błąd diagnostyczny" })); console.error("Błąd z konsoli testu"); });
  pg.errors.length = 0;                                                                // te dwa błędy są zamierzone
  await pg.click("#diag-show"); await pg.waitForSelector("#diag-text.hidden", { state: "attached" });
  await pg.click("#diag-show"); await pg.waitForSelector("#diag-text:not(.hidden)");   // ukryj i pokaż ponownie (odświeża raport; pole pojawia się z gotową treścią)
  let t = await pg.inputValue("#diag-text");
  assert.match(t, /Ostatnie błędy \(2\)/); assert.match(t, /\[błąd\] Testowy błąd diagnostyczny/); assert.match(t, /\[konsola\] Błąd z konsoli testu/);
  await pg.waitForTimeout(700);                                                        // dziennik zapisuje się w bazie z krótkim opóźnieniem
  await pg.reload(); await pg.waitForSelector(".book-card"); await openSettings(pg); await pg.click("#diag-show"); await pg.waitForSelector("#diag-text:not(.hidden)");
  t = await pg.inputValue("#diag-text");
  assert.match(t, /Testowy błąd diagnostyczny/, "błąd przetrwał odświeżenie");
  await pg.click("#diag-copy");
  await pg.waitForFunction(() => /Skopiowano informacje diagnostyczne/.test(document.getElementById("toast").textContent));
  assert.equal(await pg.evaluate(() => navigator.clipboard.readText()), await pg.inputValue("#diag-text"));
  await pg.click("#diag-clear");
  await pg.waitForFunction(() => /Ostatnie błędy \(0\)/.test(document.getElementById("diag-text").value));
  assert.deepEqual((await idbGet(pg, "settings", "errorLog")).value, []);
  pg.errors.length = 0;
});
await step("brak nieoczekiwanych błędów JS i żądań poza własnym origin", async () => {
  for (const x of [A, B, C, D]) { assert.deepEqual(x.pg.errors, [], "błędy strony"); assert.deepEqual(x.pg.external, []); }
});

await finish();
