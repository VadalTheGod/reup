// Test dymny aplikacji (src/main.js + src/db.js) w Chromium z ATRAPAMI epubjs/idb (patrz tests/browser/fakes).
// Sprawdza okablowanie: import → biblioteka → czytnik → kliknięcie słowa → tłumaczenie → pozycja → trwałość → migracja v1→v4.
// NIE sprawdza prawdziwego epub.js ani prawdziwego idb — to zrobi tests/e2e po `npm install`.
import assert from "node:assert/strict";
import { start, clickWord, noGate } from "./harness.mjs";
import { buildSampleEpub } from "../helpers/make-epub.mjs";

const { origin, browser, step, newPage, finish } = await start();

const context = await browser.newContext();
const page = await newPage(context);
await page.goto(origin + "/");
const epub = buildSampleEpub({ title: "Sample Book", author: "Test Author" });
const frame = () => page.frameLocator("#epub-viewer iframe");
await step("start: pusta biblioteka i status słownika offline", async () => {
  await page.waitForSelector("#empty-state:not(.hidden)");
  await page.waitForFunction(() => /Krumeto \d+ haseł/.test(document.getElementById("dict-status").textContent));
  assert.match(await page.textContent("#dict-status"), /baza własna 4\d/);
  assert.match(await page.textContent("#dict-status"), /3 form/);          // formy odmienione zgłoszone w stanie słownika
  assert.match(await page.textContent("#dict-status"), /Źródło: .*CC BY-SA 4\.0/);   // informacja licencyjna widoczna w aplikacji
});
await step("import EPUB: karta książki z tytułem i autorem", async () => {
  await page.setInputFiles("#file-input", { name: "sample.epub", mimeType: "application/epub+zip", buffer: epub });
  await page.waitForSelector(".book-card");
  assert.match(await page.textContent(".book-title"), /Sample Book/);
  assert.match(await page.textContent(".book-author"), /Test Author/);
});
await step("import: odrzuca plik, który nie jest EPUB", async () => {
  await page.setInputFiles("#file-input", { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await page.waitForSelector("#toast:not(.hidden)");
  assert.match(await page.textContent("#toast"), /EPUB/);
  assert.equal(await page.locator(".book-card").count(), 1);
});
await step("otwarcie książki: czytnik widoczny, treść w iframe", async () => {
  await noGate(page);
  await page.click(".cover");
  await page.waitForSelector("#reader-view:not(.hidden)");
  await frame().locator("h1").waitFor();
  assert.match(await frame().locator("body").innerText(), /Chapter One/);
});
await step("kliknięcie słowa „quiet” → baza własna (zdanie przykładowe), bez Krumeto", async () => {
  await clickWord(page, "quiet evening");
  await page.waitForSelector("#translation-popover:not(.hidden)");
  await page.waitForFunction(() => document.querySelectorAll(".translation-section").length > 0);
  assert.equal(await page.textContent("#selected-word"), "quiet");
  const txt = await page.textContent("#translation-result");
  assert.match(txt, /Baza własna/); assert.match(txt, /cichy/); assert.match(txt, /evening/); assert.doesNotMatch(txt, /Krumeto/);
  assert.match(await page.textContent("#translation-meta"), /quiet evening/);   // kontekst zdania
});
await step("słowo odmienione („entered”) → forma podstawowa „enter” z Krumeto, z oznaczeniem", async () => {
  await page.click("#close-translation");
  await clickWord(page, "entered");
  await page.waitForFunction(() => document.querySelectorAll(".translation-section").length > 0);
  assert.equal(await page.textContent("#selected-word"), "entered");
  const txt = await page.textContent("#translation-result");
  assert.match(txt, /Forma podstawowa: enter \(czas przeszły\)/); assert.match(txt, /Krumeto/); assert.match(txt, /wchodzić/);
});
await step("słowa spoza słownika → „Nie znaleziono tłumaczenia.”", async () => {
  await page.click("#close-translation");
  await clickWord(page, "stars");
  await page.waitForFunction(() => /Nie znaleziono tłumaczenia\./.test(document.getElementById("translation-result").textContent));
  assert.equal(await page.locator(".translation-section").count(), 0);
});
await step("wpis automatyczny z bazy własnej jest wyraźnie oznaczony („tłumaczenie automatyczne”)", async () => {
  await page.click("#close-translation");
  await clickWord(page, "garden");
  await page.waitForFunction(() => document.querySelectorAll(".translation-section").length > 0);
  const chip = await page.textContent(".translation-section .source-chip");
  assert.match(chip, /Uzupełnienie · tłumaczenie automatyczne/);
  assert.match(await page.textContent("#translation-result"), /ogród/);
});
await step("zamknięcie okna tłumaczenia (×)", async () => {
  await page.click("#close-translation");
  assert.ok(await page.locator("#translation-popover.hidden").count());
});
await step("zmiana rozmiaru tekstu", async () => {
  await page.click("#open-appearance");                      // A−/A+ są teraz w panelu „Wygląd tekstu”
  await page.click("#font-up");
  assert.equal(await page.evaluate(() => window.__fontSize), "110%");
  assert.equal(await page.textContent("#size-label"), "110%");
  await page.click("#close-appearance");
});
await step("nawigacja stronami aktualizuje postęp", async () => {
  await page.click("#next-page");
  await frame().locator("h1", { hasText: "Chapter Two" }).waitFor();
  await clickWord(page, "stop");                              // hasło tylko w Krumeto → drugie źródło
  await page.waitForFunction(() => document.querySelectorAll(".translation-section").length > 0);
  const t = await page.textContent("#translation-result");
  assert.match(t, /Krumeto/); assert.match(t, /zatrzymać · przestać/);   // wszystkie znaczenia, bez wybierania
  await page.click("#close-translation");
  await page.click("#next-page");
  await frame().locator("h1", { hasText: "Chapter Three" }).waitFor();
  // wyrażenia wielowyrazowe
  await clickWord(page, "looked after");
  await page.waitForFunction(() => document.querySelectorAll(".translation-section").length > 0);
  let p = await page.textContent("#translation-result");
  assert.match(p, /Wyrażenie: look after \(w tekście: „looked after”\)/); assert.match(p, /opiekować się/);
  await page.click("#close-translation");
  await clickWord(page, "after the child");                    // drugie słowo tego samego wyrażenia
  await page.waitForFunction(() => /Wyrażenie: look after/.test(document.getElementById("translation-result").textContent));
  await page.click("#close-translation");
  await clickWord(page, "found out");
  await page.waitForFunction(() => /Wyrażenie: find out/.test(document.getElementById("translation-result").textContent));
  assert.match(await page.textContent("#translation-result"), /dowiedzieć się/);
  await page.click("#close-translation");
  await clickWord(page, "look it up", 0);                       // „look” w „look it up” → wyrażenie „look up”
  await page.waitForFunction(() => /Wyrażenie: look up/.test(document.getElementById("translation-result").textContent));
  await page.click("#close-translation");
  await clickWord(page, "look it up", 5);                       // „it” w środku → bez wyrażenia
  await page.waitForFunction(() => /Nie znaleziono tłumaczenia\./.test(document.getElementById("translation-result").textContent));
  assert.doesNotMatch(await page.textContent("#translation-result"), /Wyrażenie/);
  await page.click("#close-translation");
  assert.match(await page.textContent("#progress-label"), /67%/);
});
await step("powrót do biblioteki zapisuje pozycję (postęp na karcie)", async () => {
  await page.click("#back-library");
  await page.waitForSelector("#library-view:not(.hidden)");
  await page.waitForFunction(() => /67% przeczytano/.test(document.querySelector(".progress-text")?.textContent || ""));
});
await step("zapis pozycji nie przepisuje danych książki (osobny magazyn „files”)", async () => {
  const info = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const get = (s) => new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
    const books = await get("books"), files = await get("files"); db.close();
    return { version: db.version, bookKeys: Object.keys(books[0]), hasData: "data" in books[0], fileBytes: files[0]?.data?.byteLength, cfi: books[0].cfi };
  });
  assert.equal(info.version, 4); assert.equal(info.hasData, false); assert.ok(info.fileBytes > 500); assert.equal(info.cfi, "cfi-2");
});
await step("odświeżenie strony: książka, postęp, rozmiar tekstu i pozycja przetrwały", async () => {
  await page.reload();
  await page.waitForSelector(".book-card");
  assert.match(await page.textContent(".progress-text"), /67%/);
  await page.click(".cover");
  await frame().locator("h1").waitFor();
  assert.equal(await page.evaluate(() => window.__displayed), "cfi-2");      // wznowienie od zapisanej pozycji
  assert.equal(await page.evaluate(() => window.__fontSize), "110%");
});
await step("po odświeżeniu: powrót do rozdziału 1 i tłumaczenie nadal działa", async () => {
  await page.click("#prev-page"); await page.click("#prev-page");
  await frame().locator("h1", { hasText: "Chapter One" }).waitFor();
  await clickWord(page, "quiet evening");
  await page.waitForFunction(() => /cichy/.test(document.getElementById("translation-result").textContent));
});
await step("kliknięcie w puste miejsce obok linii tekstu nie otwiera tłumaczenia", async () => {
  await page.click("#close-translation");
  const para = frame().locator("h1").first();       // kończy się słowem, więc „przyciągnięcie" kursora dałoby „one"
  await para.scrollIntoViewIfNeeded();
  const y = await para.evaluate((p) => { const r = p.ownerDocument.createRange(); r.selectNodeContents(p.firstChild); return r.getClientRects()[0].top + 10; });
  const box = await page.locator("#epub-viewer iframe").boundingBox();
  // sprawdzamy, że to naprawdę „przyciągane" do słowa przez przeglądarkę (inaczej test nic nie dowodzi)
  const snapped = await para.evaluate((p, [x, yy]) => p.ownerDocument.caretRangeFromPoint(x, yy)?.startContainer?.nodeType, [box.width - 20, y]);
  assert.equal(snapped, 3, "przeglądarka powinna zwrócić węzeł tekstowy dla pustego miejsca");
  await page.mouse.click(box.x + box.width - 20, box.y + y);
  await page.waitForTimeout(250);
  assert.ok(await page.locator("#translation-popover.hidden").count(), "okno tłumaczenia nie powinno się otworzyć");
});
await step("usuwanie książki czyści oba magazyny", async () => {
  await page.click("#back-library");
  await page.click(".delete-book");
  await page.waitForSelector("#empty-state:not(.hidden)");
  const n = await page.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); });
    const count = (s) => new Promise((res) => { const r = db.transaction(s).objectStore(s).count(); r.onsuccess = () => res(r.result); });
    return [await count("books"), await count("files")];
  });
  assert.deepEqual(n, [0, 0]);
});
await step("brak żądań poza własnym origin i brak błędów JS", async () => {
  assert.deepEqual(page.external, []); assert.deepEqual(page.errors, []);
});

// --- migracja z v0.1 (IndexedDB v1: dane EPUB w rekordzie książki) ---
const ctx2 = await browser.newContext();
const p2 = await newPage(ctx2);
await p2.goto(origin + "/__nothing__").catch(() => {});   // 404, ale ten sam origin → można zasiać IndexedDB
await p2.evaluate(async (bytes) => {
  await new Promise((res, rej) => {
    const r = indexedDB.open("czytnik-epub-db", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("books", { keyPath: "id" }); r.result.createObjectStore("settings", { keyPath: "key" }); };
    r.onsuccess = () => {
      const tx = r.result.transaction("books", "readwrite");
      tx.objectStore("books").put({ id: "old-1", fileName: "old.epub", title: "Stara książka", author: "V01", data: new Uint8Array(bytes).buffer, addedAt: 1, progress: 33, cfi: "cfi-1" });
      tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error);
    };
    r.onerror = () => rej(r.error);
  });
}, [...epub]);
await p2.goto(origin + "/");
await step("migracja v0.1→v0.2: biblioteka zachowana, dane przeniesione do „files”", async () => {
  await p2.waitForSelector(".book-card");
  assert.match(await p2.textContent(".book-title"), /Stara książka/);
  assert.match(await p2.textContent(".progress-text"), /33%/);
  const info = await p2.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); });
    const all = (s) => new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
    return { v: db.version, stores: [...db.objectStoreNames].sort(), hasData: "data" in (await all("books"))[0], bytes: (await all("files"))[0]?.data?.byteLength };
  });
  assert.equal(info.v, 4); assert.deepEqual(info.stores, ["books", "covers", "files", "hardWords", "settings"]);
  assert.equal(info.hasData, false); assert.equal(info.bytes, epub.length);
});
await step("migracja: zmigrowaną książkę da się otworzyć od zapisanej pozycji", async () => {
  await noGate(p2);
  await p2.click(".cover");
  await p2.frameLocator("#epub-viewer iframe").locator("h1").waitFor();
  assert.equal(await p2.evaluate(() => window.__displayed), "cfi-1");
});
await step("migracja: brak błędów JS", async () => assert.deepEqual(p2.errors, []));


// --- migracja z v0.2 (IndexedDB v2: bez odcisków i okładek) ---
const ctx3 = await browser.newContext();
const p3 = await newPage(ctx3);
await p3.goto(origin + "/__nothing__").catch(() => {});
await p3.evaluate(async (bytes) => {
  await new Promise((res, rej) => {
    const r = indexedDB.open("czytnik-epub-db", 2);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("books", { keyPath: "id" }); d.createObjectStore("settings", { keyPath: "key" }); d.createObjectStore("files", { keyPath: "id" }); d.createObjectStore("ownEntries", { keyPath: "word" }); };
    r.onsuccess = () => {
      const tx = r.result.transaction(["books", "files"], "readwrite");
      tx.objectStore("books").put({ id: "v2-1", fileName: "v2.epub", title: "Książka z v0.2", author: "V02", addedAt: 2, progress: 50, cfi: "cfi-1" });
      tx.objectStore("files").put({ id: "v2-1", data: new Uint8Array(bytes).buffer });
      tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error);
    };
    r.onerror = () => rej(r.error);
  });
}, [...epub]);
await p3.goto(origin + "/");
await step("migracja v0.2→v0.5: książka zachowana, nowy magazyn okładek, odcisk uzupełniony w tle", async () => {
  await p3.waitForSelector(".book-card");
  assert.match(await p3.textContent(".book-title"), /Książka z v0\.2/); assert.match(await p3.textContent(".progress-text"), /50%/);
  await p3.waitForFunction(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open("czytnik-epub-db"); r.onsuccess = () => res(r.result); });
    const b = await new Promise((res) => { const r = db.transaction("books").objectStore("books").getAll(); r.onsuccess = () => res(r.result); });
    const ok = db.version === 4 && [...db.objectStoreNames].includes("covers") && [...db.objectStoreNames].includes("hardWords") && /^[0-9a-f]{64}$/.test(b[0].hash || ""); db.close(); return ok;
  }, null, { timeout: 8000 });
});
await step("migracja v0.2→v0.5: ta sama książka dodana ręcznie jest rozpoznana jako duplikat", async () => {
  await p3.setInputFiles("#file-input", { name: "x.epub", mimeType: "application/epub+zip", buffer: epub });
  await p3.waitForFunction(() => /Ta książka jest już w bibliotece\./.test(document.getElementById("toast").textContent));
  assert.equal(await p3.locator(".book-card").count(), 1);
});
await step("okładka książki z v0.2 pojawia się po pierwszym otwarciu", async () => {
  await noGate(p3);
  await p3.click(".cover");
  await p3.frameLocator("#epub-viewer iframe").locator("h1").waitFor();
  await p3.waitForTimeout(400);
  await p3.click("#back-library");
  await p3.waitForSelector(".book-card .cover-img");
});

await finish();
