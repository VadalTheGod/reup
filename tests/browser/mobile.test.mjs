// Test na emulowanym telefonie z Androidem (Pixel 7, dotyk): układ pełnoekranowy, gesty, panel tłumaczenia,
// okładki, duplikaty, kopia zapasowa (lekka/pełna) i jej wczytanie na „czystym” urządzeniu, linki, manifest.
// Atrapy epubjs/idb jak w smoke.test.mjs — to NIE jest test na prawdziwym telefonie ani prawdziwym epub.js.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { start, devices, clickWord, wordPoint, noGate, tapFooter, revealChrome } from "./harness.mjs";
import { buildSampleEpub } from "../helpers/make-epub.mjs";

const { origin, browser, step, newPage, finish } = await start();
const pixel = devices["Pixel 7"];
const epub = buildSampleEpub();
const frame = (pg) => pg.frameLocator("#epub-viewer iframe");
const tap = async (pg, word, off = 2) => { const { x, y } = await wordPoint(pg, word, off); await pg.touchscreen.tap(x, y); return { x, y }; };
const swipe = async (cdp, from, to) => {
  const t = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
  swipe.settle = 520;   // aplikacja ignoruje „klik” doklejany po geście przez 450 ms
  await t("touchStart", [{ x: from.x, y: from.y }]);
  await t("touchMove", [{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }]);
  await t("touchMove", [{ x: to.x, y: to.y }]);
  await t("touchEnd", []);
  await new Promise((r) => setTimeout(r, swipe.settle));
};
const importEpub = async (pg, buf = epub, name = "sample.epub") => pg.setInputFiles("#file-input", { name, mimeType: "application/epub+zip", buffer: buf });
const openSettingsSheet = async (pg) => { await pg.click("#open-settings"); await pg.waitForSelector("#settings-sheet:not(.hidden)"); };
const tmp = await mkdtemp(path.join(tmpdir(), "mob-"));

const ctx = await browser.newContext({ ...pixel });
const page = await newPage(ctx);
const cdp = await ctx.newCDPSession(page);
await page.goto(origin + "/");

await step("manifest PWA: poprawny, ikony dostępne, odnośnik w <head>", async () => {
  assert.equal(await page.getAttribute('link[rel="manifest"]', "href"), "./manifest.webmanifest");
  const m = await (await page.request.get(origin + "/manifest.webmanifest")).json();
  assert.equal(m.short_name, "REUP"); assert.equal(m.display, "standalone"); assert.ok(m.start_url && m.scope);
  assert.ok(m.icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512"));
  for (const i of m.icons) assert.equal((await page.request.get(`${origin}/${i.src}`)).status(), 200, i.src);
  assert.equal(await page.title(), "REUP");
});
await step("instalacja: po „beforeinstallprompt” pojawia się przycisk; kliknięcie wywołuje systemowe okno i chowa przycisk", async () => {
  assert.ok(await page.locator("#install-box.hidden").count(), "bez zdarzenia przycisku nie ma");
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    window.__prompted = 0; e.prompt = async () => { window.__prompted++; }; e.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(e);
  });
  await page.waitForSelector("#install-box:not(.hidden)");
  await page.click("#install-app");
  await page.waitForFunction(() => window.__prompted === 1);
  assert.ok(await page.locator("#install-box.hidden").count());
  await page.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = async () => {}; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  await page.click("#install-dismiss");                                   // można też ukryć bez instalowania
  assert.ok(await page.locator("#install-box.hidden").count());
});
await step("telefon: klasa dotyku, przycisk dodawania nie zasłania nagłówka, ustawienia widoczne", async () => {
  assert.ok(await page.evaluate(() => document.body.classList.contains("touch-reading")));
  const b = await page.locator("#open-settings").boundingBox();
  assert.ok(b && b.x + b.width <= pixel.viewport.width, "ikona ustawień mieści się w ekranie");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "brak poziomego przewijania");
});
await step("import: okładka z EPUB wyświetlona w bibliotece", async () => {
  await importEpub(page);
  await page.waitForSelector(".book-card .cover-img");
  assert.ok(await page.$eval(".cover-img", (i) => i.complete && i.naturalWidth > 0));
});
await step("duplikat niedozwolony: ta sama książka drugi raz → komunikat, nadal jedna karta", async () => {
  await importEpub(page);
  await page.waitForFunction(() => /Ta książka jest już w bibliotece\./.test(document.getElementById("toast").textContent));
  assert.equal(await page.locator(".book-card").count(), 1);
  assert.equal(await page.locator("#toast.error").count(), 0);
});
await step("czytnik na całym ekranie, bez pasków (tryb immersyjny)", async () => {
  await noGate(page);
  await page.click(".cover");
  await frame(page).locator("h1").waitFor();
  await page.waitForFunction(() => document.querySelector(".topbar").getBoundingClientRect().bottom <= 0);   // koniec animacji wysuwania
  const st = await page.evaluate(() => ({ cls: [...document.body.classList], top: document.querySelector(".topbar").getBoundingClientRect().bottom, r: document.getElementById("reader-view").getBoundingClientRect().toJSON(), w: innerWidth, h: innerHeight }));
  assert.ok(st.cls.includes("in-reader") && st.cls.includes("immersive"));
  assert.ok(st.top <= 0, "górny pasek ukryty");
  assert.ok(Math.abs(st.r.width - st.w) < 1 && Math.abs(st.r.height - st.h) < 1, "czytnik wypełnia ekran");
});
await step("pełny ekran po otwarciu książki (ukrywa paski systemu)", async () => {
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), true, "po otwarciu książki przeglądarka przechodzi na pełny ekran");
});
await step("tekst książki jest niezaznaczalny na dotyku, a dotknięcie słowa nadal je rozpoznaje (bez zaznaczenia)", async () => {
  const st = await frame(page).locator("body").evaluate((b) => getComputedStyle(b).userSelect);
  assert.equal(st, "none");
  await tap(page, "quiet evening");
  await page.waitForFunction(() => document.querySelectorAll(".translation-section").length > 0);
  assert.equal(await frame(page).locator("body").evaluate((b) => b.ownerDocument.defaultView.getSelection().toString()), "", "nic nie jest zaznaczone (nie pojawi się menu zaznaczenia ani „Szukaj w Google”)");
  assert.match(await page.textContent("#translation-result"), /cichy/);
  await page.click("#close-translation");
});
await step("przesunięcie palcem w lewo → następna strona, w prawo → poprzednia; bez otwierania tłumaczenia", async () => {
  await swipe(cdp, { x: 320, y: 450 }, { x: 80, y: 460 });
  await frame(page).locator("h1", { hasText: "Chapter Two" }).waitFor();
  assert.ok(await page.locator("#translation-popover.hidden").count(), "przesunięcie nie otwiera tłumaczenia");
  await swipe(cdp, { x: 80, y: 450 }, { x: 320, y: 440 });
  await frame(page).locator("h1", { hasText: "Chapter One" }).waitFor();
});
await step("krótkie, pionowe przesunięcie nie zmienia strony", async () => {
  await swipe(cdp, { x: 200, y: 300 }, { x: 205, y: 520 });
  await page.waitForTimeout(400);
  assert.ok(await frame(page).locator("h1", { hasText: "Chapter One" }).count());
});
await step("dotknięcie słowa → tłumaczenie w panelu po przeciwnej stronie ekranu niż słowo", async () => {
  const pt = await tap(page, "quiet evening");
  await page.waitForFunction(() => document.querySelectorAll(".translation-section").length > 0);
  const st = await page.evaluate(() => { const r = document.getElementById("translation-popover").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, atTop: document.getElementById("translation-popover").classList.contains("at-top"), h: innerHeight, w: innerWidth, left: r.left, right: r.right }; });
  assert.equal(st.atTop, pt.y > st.h / 2, "panel przy górnej krawędzi tylko, gdy słowo jest w dolnej połowie");
  assert.ok(pt.y < st.top || pt.y > st.bottom, "panel nie zasłania dotkniętego słowa");
  assert.ok(st.left >= 0 && st.right <= st.w, "panel mieści się w szerokości ekranu");
  assert.match(await page.textContent("#translation-result"), /cichy/);
  assert.equal(await page.locator("#translation-result a.wiki-link").count(), 0, "baza własna nie ma linku do Wiktionary");
});
await step("dotknięcie w miejsce bez słowa zamyka panel, a kolejne przywołuje pasek (i odwrotnie)", async () => {
  const box = await page.locator("#epub-viewer iframe").boundingBox();
  await page.touchscreen.tap(box.x + box.width - 6, box.y + box.height * 0.5);       // pusty margines
  await page.waitForFunction(() => document.getElementById("translation-popover").classList.contains("hidden"));
  assert.ok(await page.evaluate(() => document.body.classList.contains("immersive")), "pierwsze dotknięcie tylko zamknęło panel");
  await page.touchscreen.tap(box.x + box.width - 6, box.y + box.height * 0.5);
  await page.waitForFunction(() => !document.body.classList.contains("immersive"));
  await page.waitForFunction(() => document.querySelector(".topbar").getBoundingClientRect().bottom > 0);   // pasek wysunięty
  await page.touchscreen.tap(box.x + box.width - 6, box.y + box.height * 0.5);       // pusty margines chowa widoczny pasek (stopka służy wtedy suwakowi)
  await page.waitForFunction(() => document.body.classList.contains("immersive"));
  await page.waitForFunction(() => document.querySelector(".topbar").getBoundingClientRect().bottom <= 0);
});
await step("słowo tuż przy GÓRNEJ krawędzi ekranu da się przetłumaczyć (nie przywołuje paska)", async () => {
  await frame(page).locator("body").evaluate((b) => { b.style.paddingTop = "0px"; });
  const y = await frame(page).locator("h1").evaluate((h) => { const r = h.getBoundingClientRect(); return r.top + r.height / 2; });
  const h = await frame(page).locator("body").evaluate((b) => b.ownerDocument.defaultView.innerHeight);
  assert.ok(y < h * 0.12, `nagłówek leży w górnych 12% ekranu (y=${Math.round(y)} z ${h}) — dawna „strefa paska”`);
  await tap(page, "Chapter");
  await page.waitForSelector("#translation-popover:not(.hidden)");
  assert.equal(await page.textContent("#selected-word"), "chapter");
  assert.ok(await page.evaluate(() => document.body.classList.contains("immersive")), "pasek pozostał ukryty");
  await page.click("#close-translation");
});
await step("słowo tuż przy DOLNEJ krawędzi ekranu da się przetłumaczyć (nie przywołuje paska)", async () => {
  const pos = await frame(page).locator("body").evaluate((b) => {                       // przesuwamy akapit ze słowem do ostatnich ~7% wysokości ekranu
    const w = b.ownerDocument.defaultView, p = [...b.querySelectorAll("p")].find((x) => x.textContent.includes("quiet evening"));
    b.style.paddingTop = `${Math.max(0, w.innerHeight * 0.93 - p.getBoundingClientRect().top - 20)}px`;
    const r = p.getBoundingClientRect(); return { top: r.top, h: w.innerHeight };
  });
  assert.ok(pos.top > pos.h * 0.88, `akapit leży w dolnych 12% ekranu (top=${Math.round(pos.top)} z ${pos.h})`);
  await tap(page, "quiet evening");
  await page.waitForSelector("#translation-popover:not(.hidden)");
  assert.equal(await page.textContent("#selected-word"), "quiet");
  assert.ok(await page.evaluate(() => document.body.classList.contains("immersive")), "pasek pozostał ukryty");
  await page.click("#close-translation");
  await frame(page).locator("body").evaluate((b) => { b.style.paddingTop = "0px"; });
});
await step("pasek przywołuje stopka z postępem (poza tekstem), a chowa go dotknięcie pustego miejsca", async () => {
  await tapFooter(page);
  await page.waitForFunction(() => !document.body.classList.contains("immersive"));
  const box = await page.locator("#epub-viewer iframe").boundingBox();
  await page.touchscreen.tap(box.x + box.width - 6, box.y + box.height * 0.5);          // pusty margines
  await page.waitForFunction(() => document.body.classList.contains("immersive"));
});
await step("Krumeto: link do Wiktionary (wymóg źródła) przy słowie i wyrażeniu", async () => {
  await swipe(cdp, { x: 320, y: 450 }, { x: 80, y: 460 });
  await frame(page).locator("h1", { hasText: "Chapter Two" }).waitFor();
  await tap(page, "stop talking");
  await page.waitForFunction(() => document.querySelector("#translation-result a.wiki-link"));
  const a = await page.$eval("#translation-result a.wiki-link", (n) => ({ href: n.href, target: n.target, rel: n.rel }));
  assert.equal(a.href, "https://en.wiktionary.org/wiki/stop#English"); assert.equal(a.target, "_blank"); assert.match(a.rel, /noopener/);
  await swipe(cdp, { x: 320, y: 450 }, { x: 80, y: 460 });
  await frame(page).locator("h1", { hasText: "Chapter Three" }).waitFor();
  await tap(page, "looked after");
  await page.waitForFunction(() => /Wyrażenie: look after/.test(document.getElementById("translation-result").textContent));
  assert.equal(await page.$eval("#translation-result a.wiki-link", (n) => n.href), "https://en.wiktionary.org/wiki/look_after#English");
});
await step("powrót do biblioteki zapisuje postęp po przesunięciach", async () => {
  await page.click("#close-translation");
  const vb = await page.locator("#epub-viewer iframe").boundingBox();
  await revealChrome(page);                                                               // stopka przywołuje pasek (jest ukryty)
  await page.waitForFunction(() => !document.body.classList.contains("immersive"));
  await page.click("#back-library");
  await page.waitForFunction(() => !document.fullscreenElement);                         // wyjście z pełnego ekranu jest asynchroniczne
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false, "po powrocie do biblioteki pełny ekran jest wyłączony");
  await page.waitForFunction(() => /67% przeczytano/.test(document.querySelector(".progress-text")?.textContent || ""));
});

await step("ustawienia: ochrona danych, „O aplikacji”, licencje i atrybucja Krumeto", async () => {
  await openSettingsSheet(page);
  await page.waitForFunction(() => document.getElementById("persist-status").textContent.length > 10);
  assert.match(await page.textContent("#persist-status"), /(chronione|trwale)/);
  const about = await page.textContent("#about-text");
  assert.match(about, /REUP/); assert.match(about, /Read English\. Understand Polish\./); assert.match(about, /CC BY-SA 4\.0/);
  await page.click("#show-licenses");
  await page.waitForFunction(() => document.getElementById("licenses").textContent.length > 50);
  const lic = await page.textContent("#licenses");
  assert.match(lic, /CC BY-SA 4\.0/); assert.match(lic, /Zmiany:/); assert.match(lic, /Wiktionary/);
  assert.match(lic, /BRAK PLIKU \(krumeto-THIRD_PARTY_NOTICES\.txt\)/);   // w testach nie ma prawdziwych plików informacyjnych — aplikacja to jawnie zgłasza
});
let lightPath, fullPath;
await step("kopia lekka: plik JSON z odciskiem, postępem i bez danych książki", async () => {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#backup-light")]);
  assert.match(dl.suggestedFilename(), /^reup-kopia-lekka-\d{4}-\d{2}-\d{2}\.json$/);
  lightPath = path.join(tmp, dl.suggestedFilename()); await dl.saveAs(lightPath);
  const m = JSON.parse(await readFile(lightPath, "utf8"));
  assert.equal(m.format, "reup-backup"); assert.equal(m.kind, "light"); assert.equal(m.books.length, 1);
  assert.match(m.books[0].hash, /^[0-9a-f]{64}$/); assert.equal(m.books[0].progress, 67); assert.equal(m.books[0].cfi, "cfi-2"); assert.ok(!("file" in m.books[0]));
  assert.ok((await readFile(lightPath)).length < 2000, "kopia lekka jest mała");
});
await step("kopia pełna: ZIP z manifestem i plikiem EPUB zgodnym z odciskiem", async () => {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#backup-full")]);
  assert.match(dl.suggestedFilename(), /^reup-kopia-pelna-.*\.zip$/);
  fullPath = path.join(tmp, dl.suggestedFilename()); await dl.saveAs(fullPath);
  const py = spawnSync("python3", ["-c", "import zipfile,sys,json,hashlib;z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read('manifest.json'));b=m['books'][0];d=z.read(b['file']);print(json.dumps({'kind':m['kind'],'file':b['file'],'ok':hashlib.sha256(d).hexdigest()==b['hash'],'n':len(m['books'])}))", fullPath], { encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  assert.deepEqual(JSON.parse(py.stdout), { kind: "full", file: JSON.parse(py.stdout).file, ok: true, n: 1 });
  assert.equal(JSON.parse(py.stdout).file.startsWith("books/"), true);
});
await step("uszkodzona kopia → „Nie udało się wczytać kopii zapasowej.” i biblioteka bez zmian", async () => {
  await page.setInputFiles("#backup-input", { name: "zla.json", mimeType: "application/json", buffer: Buffer.from("{nie json") });
  await page.waitForFunction(() => /Nie udało się wczytać kopii zapasowej\./.test(document.getElementById("toast").textContent));
  await page.setInputFiles("#backup-input", { name: "obca.json", mimeType: "application/json", buffer: Buffer.from('{"format":"cos","books":[]}') });
  await page.waitForFunction(() => document.getElementById("toast").classList.contains("error"));
  await page.click("#close-settings");
  assert.equal(await page.locator(".book-card").count(), 1);
});

// --- nowe „urządzenie”: kopia lekka → oczekujący postęp → dodanie książki przypisuje postęp ---
const ctx2 = await browser.newContext({ ...pixel });
const p2 = await newPage(ctx2);
await p2.goto(origin + "/");
await step("nowe urządzenie: kopia lekka → książka czeka z zapamiętanym postępem", async () => {
  await p2.waitForSelector("#empty-state:not(.hidden)");
  await openSettingsSheet(p2);
  await p2.setInputFiles("#backup-input", lightPath);
  await p2.waitForFunction(() => /czeka na książki 1/.test(document.getElementById("toast").textContent));
  assert.match(await p2.textContent("#pending-list"), /Sample Book.*67%/);
  assert.equal(await p2.locator(".book-card").count(), 0, "kopia lekka nie dodaje książek");
  await p2.click("#close-settings");
});
await step("dodanie tej książki przypisuje zapisany postęp i usuwa ją z oczekujących", async () => {
  await importEpub(p2);
  await p2.waitForFunction(() => /Przywrócono zapisany postęp/.test(document.getElementById("toast").textContent));
  assert.match(await p2.textContent(".progress-text"), /67%/);
  await openSettingsSheet(p2);
  await p2.waitForSelector("#pending-box.hidden", { state: "attached" }); await p2.click("#close-settings");
  await openSettingsSheet(p2);
  await p2.uncheck("#pref-fullscreen");                                    // użytkownik wyłącza pełny ekran w ustawieniach
  await p2.click("#close-settings");
  await noGate(p2);
  await p2.click(".cover");
  await frame(p2).locator("h1").waitFor();
  assert.equal(await p2.evaluate(() => !!document.fullscreenElement), false, "z wyłączonym ustawieniem książka otwiera się bez pełnego ekranu");
  assert.equal(await p2.evaluate(() => window.__displayed), "cfi-2", "czytanie wznowione od zapisanej pozycji");
});

// --- trzecie „urządzenie”: kopia pełna ---
const ctx3 = await browser.newContext({ ...pixel });
const p3 = await newPage(ctx3);
await p3.goto(origin + "/");
await step("nowe urządzenie: kopia pełna odtwarza książkę (z okładką i postępem), powtórne wczytanie nie dubluje", async () => {
  await p3.waitForSelector("#empty-state:not(.hidden)");
  await openSettingsSheet(p3);
  await p3.setInputFiles("#backup-input", fullPath);
  await p3.waitForFunction(() => /nowe książki 1/.test(document.getElementById("toast").textContent));
  await p3.click("#close-settings");
  await p3.waitForSelector(".book-card .cover-img");
  assert.match(await p3.textContent(".progress-text"), /67%/);
  await openSettingsSheet(p3);
  await p3.setInputFiles("#backup-input", fullPath);
  await p3.waitForFunction(() => /nowe książki 0/.test(document.getElementById("toast").textContent));
  await p3.click("#close-settings");
  assert.equal(await p3.locator(".book-card").count(), 1);
});
await step("kopia pełna: książka z kopii jest tą samą książką (duplikat przy ręcznym imporcie wykryty po odcisku)", async () => {
  await importEpub(p3, epub, "inna-nazwa-pliku.epub");
  await p3.waitForFunction(() => /Ta książka jest już w bibliotece\./.test(document.getElementById("toast").textContent));
  assert.equal(await p3.locator(".book-card").count(), 1);
});
await step("brak błędów JS i żądań poza własnym origin na wszystkich „urządzeniach”", async () => {
  // na pierwszej stronie są dwa OCZEKIWANE wpisy w konsoli: celowo wczytane uszkodzone kopie (aplikacja pokazała komunikat)
  assert.equal(page.errors.filter((e) => !/importBackup/.test(e)).length, 0); assert.equal(page.errors.length, 2);
  for (const p of [p2, p3]) assert.deepEqual(p.errors, []);
  for (const p of [page, p2, p3]) assert.deepEqual(p.external, []);
});

await finish();
