// Wersja 5: lista trudnych słówek i „Rozgrzewka” (pytanie przed czytaniem). Emulowany Android; atrapy epubjs/idb.
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { start, devices, wordPoint, revealChrome } from "./harness.mjs";
import { buildSampleEpub } from "../helpers/make-epub.mjs";

const { origin, browser, step, newPage, finish } = await start();
const pixel = devices["Pixel 7"];
const epub = buildSampleEpub();
const tmp = await mkdtemp(path.join(tmpdir(), "gate-"));
const frame = (pg) => pg.frameLocator("#epub-viewer iframe");
const gateOpen = (pg) => pg.waitForSelector("#gate:not(.hidden)");
const wrong = (pg) => pg.click('#gate-options .gate-opt[data-correct="false"] >> nth=0');
const right = (pg) => pg.click('#gate-options .gate-opt[data-correct="true"]');
const gateWord = (pg) => pg.textContent("#gate-word");
const openSettings = async (pg) => { await pg.click("#open-settings"); await pg.waitForSelector("#settings-sheet:not(.hidden)"); await pg.waitForFunction(() => document.getElementById("quiz-info").textContent.length > 5); };
const closeSettings = async (pg) => { await pg.click("#close-settings"); await pg.waitForSelector("#settings-sheet.hidden", { state: "attached" }); };
const readerOpen = (pg) => pg.waitForSelector("#reader-view:not(.hidden)");
const toLibrary = async (pg) => {                                       // z czytnika do biblioteki (pasek → ←)
  await revealChrome(pg);
  await pg.click("#back-library"); await pg.waitForSelector("#library-view:not(.hidden)");
};
const idb = (pg, store) => pg.evaluate(async (st) => {
  const db = await new Promise((res) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); });
  const all = await new Promise((res) => { const r = db.transaction(st).objectStore(st).getAll(); r.onsuccess = () => res(r.result); }); db.close(); return all;
}, store);

const ctx = await browser.newContext({ ...pixel });
const page = await newPage(ctx);
await page.goto(origin + "/");
await page.setInputFiles("#file-input", { name: "s.epub", mimeType: "application/epub+zip", buffer: epub });
await page.waitForSelector(".book-card");

await step("ustawienia Rozgrzewki: domyślnie włączona, 1 pytanie, raz na 12 godzin, trudność średnia; informacja o puli", async () => {
  await openSettings(page);
  assert.equal(await page.isChecked("#quiz-enabled"), true);
  assert.equal(await page.inputValue("#quiz-questions"), "1"); assert.equal(await page.inputValue("#quiz-interval"), "12h"); assert.equal(await page.inputValue("#quiz-difficulty"), "medium");
  assert.deepEqual(await page.locator("#quiz-interval option").allTextContents(), ["Przy każdym otwarciu książki", "Raz na 12 godzin", "Raz na dobę"]);
  assert.deepEqual(await page.locator("#quiz-difficulty option").allTextContents(), ["Łatwe", "Średnie", "Trudne"]);
  const info = await page.textContent("#quiz-info");
  assert.match(info, /Na liście trudnych: 0\./); assert.match(info, /Słów ze słownika do pytań: \d+/); assert.doesNotMatch(info, /nie ma danych o częstości/);
  await closeSettings(page);
});
await step("pierwsze otwarcie książki: najpierw pytanie (4 opcje + „Nie wiem”), książka jeszcze zamknięta", async () => {
  await page.click(".cover");
  await gateOpen(page);
  assert.ok((await gateWord(page)).length > 1);
  assert.equal(await page.locator("#gate-options .gate-opt").count(), 4);
  assert.equal(await page.locator('#gate-options .gate-opt[data-correct="true"]').count(), 1);
  assert.equal(await page.textContent("#gate-idk"), "Nie wiem");
  assert.equal(await page.textContent("#gate-title"), "Co oznacza to słowo?");
  assert.ok(await page.locator("#reader-view.hidden").count());
});
await step("zła odpowiedź: pokazuje poprawną, blokuje opcje, „Następne słowo” losuje inne słowo", async () => {
  const first = await gateWord(page);
  await wrong(page);
  await page.waitForSelector("#gate-feedback:not(.hidden)");
  assert.match(await page.textContent("#gate-feedback-text"), /Niestety nie\..*Wylosuję inne słowo/);
  assert.equal(await page.locator("#gate-options .gate-opt.correct").count(), 1);
  assert.equal(await page.locator("#gate-options .gate-opt.wrong").count(), 1);
  assert.equal(await page.locator("#gate-options .gate-opt:not([disabled])").count(), 0);
  assert.ok(await page.locator("#gate-idk.hidden").count());
  await page.click("#gate-next");
  await page.waitForFunction((w) => document.getElementById("gate-word").textContent !== w && document.getElementById("gate-feedback").classList.contains("hidden"), first);
  assert.equal(await page.locator("#gate-options .gate-opt:not([disabled])").count(), 4);
});
await step("„Nie wiem” liczy się jak błąd i też pokazuje poprawną odpowiedź", async () => {
  await page.click("#gate-idk");
  await page.waitForSelector("#gate-feedback:not(.hidden)");
  assert.match(await page.textContent("#gate-feedback-text"), /Poprawna odpowiedź: „.+”\. Wylosuję inne słowo/);
  assert.equal(await page.locator("#gate-options .gate-opt.wrong").count(), 0);
  await page.click("#gate-next");
  await page.waitForFunction(() => document.getElementById("gate-feedback").classList.contains("hidden"));
});
await step("dobra odpowiedź: bramka znika, książka się otwiera, pełny ekran, zapisany czas zaliczenia", async () => {
  await right(page);
  await readerOpen(page);
  await frame(page).locator("h1").waitFor();
  assert.ok(await page.locator("#gate.hidden").count());
  await page.waitForFunction(() => !!document.fullscreenElement);                 // wejście w pełny ekran jest asynchroniczne
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), true, "gest odpowiedzi wystarcza do wejścia w pełny ekran");
  const quiz = (await idb(page, "settings")).find((x) => x.key === "quiz").value;
  assert.ok(quiz.lastPassedAt > Date.now() - 60000);
});
await step("dodawanie do trudnych z okna tłumaczenia: przycisk przełącza, zapisuje zdanie i tytuł książki", async () => {
  await page.evaluate(() => { const el = document.getElementById("progress-slider"); el.value = "50"; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await frame(page).locator("h1", { hasText: "Chapter Two" }).waitFor();
  await page.waitForTimeout(600);
  const pt = await wordPoint(page, "stop talking"); await page.touchscreen.tap(pt.x, pt.y);
  await page.waitForSelector("#translation-result .hard-btn");
  assert.equal(await page.textContent("#translation-result .hard-btn"), "☆ Trudne");
  await page.click("#translation-result .hard-btn");
  await page.waitForFunction(() => document.querySelector("#translation-result .hard-btn")?.getAttribute("aria-pressed") === "true");
  assert.equal(await page.textContent("#translation-result .hard-btn"), "★ Na liście trudnych");
  await page.click("#translation-result .hard-btn");                                         // usunięcie
  await page.waitForFunction(() => document.querySelector("#translation-result .hard-btn")?.getAttribute("aria-pressed") === "false");
  await page.click("#translation-result .hard-btn");                                         // ponowne dodanie
  await page.waitForFunction(() => document.querySelector("#translation-result .hard-btn")?.getAttribute("aria-pressed") === "true");
  const rows = await idb(page, "hardWords");
  assert.equal(rows.length, 1); assert.equal(rows[0].lemma, "stop"); assert.equal(rows[0].bookTitle, "Sample Book"); assert.match(rows[0].sentence, /stop talking about the city/); assert.equal(rows[0].lastAskedAt, 0);
});
await step("lista trudnych słówek (⚙): słowo, tłumaczenie, zdanie, książka; Wstecz wraca do biblioteki", async () => {
  await page.click("#close-translation");
  await toLibrary(page);
  await openSettings(page);
  await page.waitForFunction(() => /Na liście trudnych: 1\./.test(document.getElementById("quiz-info").textContent));
  await page.click("#open-hard");
  await page.waitForSelector("#hard-sheet:not(.hidden)");
  assert.ok(await page.locator("#settings-sheet.hidden").count(), "panel listy zastępuje ustawienia");
  const t = await page.textContent("#hard-list");
  assert.match(t, /stop/); assert.match(t, /zatrzymać/); assert.match(t, /stop talking about the city/); assert.match(t, /Sample Book/);
  await page.goBack();
  await page.waitForSelector("#hard-sheet.hidden", { state: "attached" });
  assert.ok(await page.locator("#library-view:not(.hidden)").count());
});
await step("w ciągu 12 godzin od zaliczenia kolejne otwarcie nie pyta", async () => {
  await page.click(".cover");
  await readerOpen(page);
  assert.ok(await page.locator("#gate.hidden").count());
  await toLibrary(page);
});
await step("„przy każdym otwarciu”: pytanie wraca; pierwsze słowo pochodzi z listy trudnych (ze zdaniem), a po błędzie losowane jest inne ze słownika", async () => {
  await openSettings(page); await page.selectOption("#quiz-interval", "always"); await closeSettings(page);
  await page.click(".cover"); await gateOpen(page);
  assert.equal(await gateWord(page), "stop");
  assert.equal(await page.textContent("#gate-title"), "Co oznacza to słowo z Twojej listy?");
  assert.match(await page.textContent("#gate-sentence"), /stop talking about the city/);
  await wrong(page);
  await page.waitForSelector("#gate-feedback:not(.hidden)");
  const row = (await idb(page, "hardWords"))[0];
  assert.equal(row.lastCorrect, false); assert.ok(row.lastAskedAt > 0, "wynik pytania zapamiętany przy słowie z listy");
  await page.click("#gate-next");
  await page.waitForFunction(() => document.getElementById("gate-word").textContent !== "stop" && document.getElementById("gate-feedback").classList.contains("hidden"));
  assert.ok(await page.locator("#gate-sentence.hidden").count(), "słowo ze słownika nie ma zdania z książki");
  assert.equal(await page.textContent("#gate-title"), "Co oznacza to słowo?");
});
await step("Anuluj (×) wraca do biblioteki bez czytania i nie zalicza bramki; Wstecz robi to samo", async () => {
  await page.click("#gate-cancel");
  await page.waitForSelector("#gate.hidden", { state: "attached" });
  assert.ok(await page.locator("#library-view:not(.hidden)").count()); assert.ok(await page.locator("#reader-view.hidden").count());
  await page.click(".cover"); await gateOpen(page);
  await page.goBack();
  await page.waitForSelector("#gate.hidden", { state: "attached" });
  assert.ok(await page.locator("#library-view:not(.hidden)").count());
  assert.equal(await page.evaluate(() => history.state), null, "po zamknięciu bramki historia jest „czysta”");
});
await step("dobra odpowiedź na słowo z listy zapisuje wynik; 2 pytania: „1 z 2”, „2 z 2”, dopiero potem książka", async () => {
  await openSettings(page); await page.selectOption("#quiz-questions", "2"); await closeSettings(page);
  await page.click(".cover"); await gateOpen(page);
  assert.equal(await page.textContent("#gate-eyebrow"), "ROZGRZEWKA · 1 z 2");
  assert.equal(await gateWord(page), "stop");
  await right(page);
  await page.waitForFunction(() => document.getElementById("gate-eyebrow").textContent === "ROZGRZEWKA · 2 z 2");
  assert.equal((await idb(page, "hardWords"))[0].lastCorrect, true);
  assert.notEqual(await gateWord(page), "stop", "to samo słowo nie jest pytane dwa razy w jednej bramce");
  assert.ok(await page.locator("#reader-view.hidden").count());
  await right(page);
  await readerOpen(page);
  await toLibrary(page);
});
await step("ustawienia zapamiętane po odświeżeniu; wyłączenie blokuje pola i otwiera książkę bez pytania", async () => {
  await page.reload(); await page.waitForSelector(".book-card");
  await openSettings(page);
  assert.equal(await page.inputValue("#quiz-interval"), "always"); assert.equal(await page.inputValue("#quiz-questions"), "2");
  await page.uncheck("#quiz-enabled");
  assert.equal(await page.isDisabled("#quiz-questions"), true); assert.equal(await page.isDisabled("#quiz-difficulty"), true);
  await closeSettings(page);
  await page.click(".cover"); await readerOpen(page);
  assert.ok(await page.locator("#gate.hidden").count());
  await toLibrary(page);
  await openSettings(page); await page.check("#quiz-enabled"); await page.selectOption("#quiz-questions", "1"); await closeSettings(page);
});
let lightFile;
await step("kopia zapasowa: trudne słówka i ustawienia Rozgrzewki w pliku; wczytanie na „czystym” urządzeniu scala bez duplikatów", async () => {
  await openSettings(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#backup-light")]);
  lightFile = path.join(tmp, "k.json"); await dl.saveAs(lightFile);
  const m = JSON.parse(await readFile(lightFile, "utf8"));
  assert.equal(m.hardWords.length, 1); assert.equal(m.hardWords[0].lemma, "stop"); assert.equal(m.settings.quiz.interval, "always");
  const ctx2 = await browser.newContext({ ...pixel }); const p2 = await newPage(ctx2); await p2.goto(origin + "/");
  await p2.waitForSelector("#empty-state:not(.hidden)");
  await p2.click("#open-settings"); await p2.setInputFiles("#backup-input", lightFile);
  await p2.waitForFunction(() => /Trudne słówka: \+1/.test(document.getElementById("toast").textContent));
  await p2.waitForFunction(() => document.getElementById("quiz-interval").value === "always");
  assert.match(await p2.textContent("#quiz-info"), /Na liście trudnych: 1\./);
  await p2.setInputFiles("#backup-input", lightFile);                                           // drugi raz: bez duplikatów
  await p2.waitForFunction(() => /Wczytano kopię/.test(document.getElementById("toast").textContent) && !/Trudne słówka/.test(document.getElementById("toast").textContent));
  assert.equal((await idb(p2, "hardWords")).length, 1);
  assert.deepEqual(p2.errors.filter((e) => !/importBackup/.test(e)), []);
});
await step("bez słownika Krumeto pytania są niedostępne: informacja w ustawieniach, książka otwiera się bez bramki", async () => {
  const ctx3 = await browser.newContext({ ...pixel }); const p3 = await newPage(ctx3);
  await p3.route("**/dictionary/krumeto.json", (r) => r.fulfill({ status: 404, body: "nie ma" }));
  await p3.goto(origin + "/");
  await p3.setInputFiles("#file-input", { name: "s.epub", mimeType: "application/epub+zip", buffer: epub });
  await p3.waitForSelector(".book-card");
  await openSettings(p3);
  assert.match(await p3.textContent("#quiz-info"), /Brak słownika Krumeto/);
  assert.equal(await p3.isChecked("#quiz-enabled"), true);
  await closeSettings(p3);
  await p3.click(".cover"); await readerOpen(p3);
  assert.ok(await p3.locator("#gate.hidden").count(), "brak słownika → nie blokujemy czytania");
});
await step("migracja bazy v0.4 → v0.5: istniejąca biblioteka zachowana, nowy magazyn trudnych słówek", async () => {
  const ctx4 = await browser.newContext(); const p4 = await newPage(ctx4);
  await p4.goto(origin + "/__nothing__").catch(() => {});
  await p4.evaluate(async (bytes) => {
    await new Promise((res, rej) => {
      const r = indexedDB.open("czytnik-epub-db", 3);
      r.onupgradeneeded = () => { const d = r.result; for (const n of ["books", "files", "covers"]) d.createObjectStore(n, { keyPath: "id" }); d.createObjectStore("settings", { keyPath: "key" }); };
      r.onsuccess = () => {
        const tx = r.result.transaction(["books", "files"], "readwrite");
        tx.objectStore("books").put({ id: "v3-1", fileName: "v3.epub", title: "Książka z v0.4", author: "V04", addedAt: 3, progress: 20, cfi: "cfi-0" });
        tx.objectStore("files").put({ id: "v3-1", data: new Uint8Array(bytes).buffer });
        tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error);
      };
      r.onerror = () => rej(r.error);
    });
  }, [...epub]);
  await p4.goto(origin + "/");
  await p4.waitForSelector(".book-card");
  assert.match(await p4.textContent(".book-title"), /Książka z v0\.4/);
  const info = await p4.evaluate(async () => { const db = await new Promise((res) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); }); const o = { v: db.version, stores: [...db.objectStoreNames].sort() }; db.close(); return o; });
  assert.deepEqual(info, { v: 4, stores: ["books", "covers", "files", "hardWords", "settings"] });
  await openSettings(p4); assert.match(await p4.textContent("#quiz-info"), /Na liście trudnych: 0\./);
  assert.deepEqual(p4.errors, []);
});
await step("brak błędów JS i żądań poza własnym origin (główne „urządzenie”)", async () => { assert.deepEqual(page.errors, []); assert.deepEqual(page.external, []); });

await finish();
