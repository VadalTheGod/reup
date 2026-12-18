// Pakiet A (v0.4): motywy (w tym czarny), krój/interlinia/marginesy/rozmiar, spis treści, suwak postępu,
// przycisk „Wstecz” (warstwy historii), ekran nie gaśnie (Wake Lock). Emulowany Android (Pixel 7); atrapy epubjs/idb.
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { start, devices, wordPoint, noGate, revealChrome } from "./harness.mjs";
import { buildSampleEpub } from "../helpers/make-epub.mjs";

const { origin, browser, step, newPage, finish } = await start();
const pixel = devices["Pixel 7"];
const epub = buildSampleEpub();
const frame = (pg) => pg.frameLocator("#epub-viewer iframe");
const tmp = await mkdtemp(path.join(tmpdir(), "ui-"));
const attr = (pg) => pg.evaluate(() => document.documentElement.getAttribute("data-theme"));
const seg = (pg, id, label) => pg.click(`#${id} button:has-text("${label}")`);
// po wejściu w pełny ekran przeglądarka chwilę „połyka” pierwsze dotknięcie — czekamy, zanim przywołamy pasek
const showChrome = (pg) => revealChrome(pg);

const ctx = await browser.newContext({ ...pixel });
// atrapa Wake Lock: liczy żądania i zwolnienia; „system” może zwolnić blokadę (ukrycie karty)
await ctx.addInitScript(() => {
  window.__wake = { req: 0, rel: 0, current: null };
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => {
    window.__wake.req++;
    const s = new EventTarget();
    s.release = async () => { window.__wake.rel++; window.__wake.current = null; s.dispatchEvent(new Event("release")); };
    window.__wake.current = s; return s;
  } } });
});
const page = await newPage(ctx);
await page.goto(origin + "/");
await page.setInputFiles("#file-input", { name: "s.epub", mimeType: "application/epub+zip", buffer: epub });
await page.waitForSelector(".book-card");

await step("przycisk Wstecz: w ustawieniach zamyka tylko panel; na bibliotece nic więcej nie robi", async () => {
  await page.click("#open-settings"); await page.waitForSelector("#settings-sheet:not(.hidden)");
  assert.equal(await page.goBack() !== undefined, true);
  await page.waitForSelector("#settings-sheet.hidden", { state: "attached" });
  assert.ok(await page.locator(".book-card").count(), "biblioteka nadal widoczna");
  assert.equal(await page.evaluate(() => history.length > 0), true);
});
await step("ustawienia → „Motyw, krój i rozmiar tekstu…” podmienia panel; Wstecz zamyka panel wyglądu", async () => {
  await page.click("#open-settings"); await page.click("#settings-appearance");
  await page.waitForSelector("#appearance-sheet:not(.hidden)");
  assert.ok(await page.locator("#settings-sheet.hidden").count());
  await page.goBack();
  await page.waitForSelector("#appearance-sheet.hidden", { state: "attached" });
});
await step("motyw „Czarny” (OLED): atrybut, tło strony #000, kolor paska przeglądarki, zapis w pamięci", async () => {
  await page.click("#open-settings"); await page.click("#settings-appearance");
  assert.equal(await page.locator("#seg-theme button").count(), 5);
  await seg(page, "seg-theme", "Czarny");
  assert.equal(await attr(page), "black");
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), "rgb(0, 0, 0)");
  assert.equal(await page.getAttribute('meta[name="theme-color"]', "content"), "#000000");
  assert.equal(await page.evaluate(() => localStorage.getItem("reup-theme")), "black");
  assert.equal(await page.getAttribute('#seg-theme button[aria-checked="true"]', "role"), "radio");
  await page.click("#close-appearance");
});
await step("motyw zapamiętany: po odświeżeniu jest czarny od razu (bez „mrugnięcia” jasnym)", async () => {
  await page.addInitScript(() => { window.__firstTheme = null; document.addEventListener("DOMContentLoaded", () => { window.__firstTheme = document.documentElement.getAttribute("data-theme"); }); });
  await page.reload(); await page.waitForSelector(".book-card");
  assert.equal(await page.evaluate(() => window.__firstTheme), "black", "motyw ustawiony skryptem w <head>, zanim zadziała reszta aplikacji");
  assert.equal(await attr(page), "black");
});
await step("motyw „Auto” podąża za ustawieniem systemu (jasny ↔ ciemny)", async () => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.click("#open-settings"); await page.click("#settings-appearance"); await seg(page, "seg-theme", "Auto");
  assert.equal(await attr(page), "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "light");
  await seg(page, "seg-theme", "Sepia"); assert.equal(await attr(page), "sepia");
  await seg(page, "seg-theme", "Ciemny"); assert.equal(await attr(page), "dark");
  await seg(page, "seg-theme", "Czarny");
  await page.click("#close-appearance");
});

await step("czytnik: książka dostaje kolory motywu (czarne tło, jasny tekst), a po zmianie motywu od razu", async () => {
  await noGate(page);
  await page.click(".cover");
  await frame(page).locator("h1").waitFor();
  const read = () => frame(page).locator("body").evaluate((b) => { const c = getComputedStyle(b); return { bg: c.backgroundColor, color: c.color, ff: c.fontFamily, lh: parseFloat(c.lineHeight) / parseFloat(c.fontSize) }; });
  let st = await read();
  assert.equal(st.bg, "rgb(0, 0, 0)"); assert.equal(st.color, "rgb(189, 189, 183)");                // --reader-ink czarnego motywu #bdbdb7
  await showChrome(page);
  await page.click("#open-appearance");
  await seg(page, "seg-theme", "Sepia");
  st = await read(); assert.equal(st.bg, "rgb(248, 240, 220)"); assert.equal(st.color, "rgb(59, 47, 32)");
  await seg(page, "seg-theme", "Jasny"); st = await read(); assert.equal(st.bg, "rgb(255, 254, 250)");
  await seg(page, "seg-theme", "Czarny");
});
await step("krój, interlinia i marginesy działają na żywo; zmiana marginesów przelicza układ", async () => {
  const read = () => frame(page).locator("body").evaluate((b) => { const c = getComputedStyle(b); return { ff: c.fontFamily, lh: parseFloat(c.lineHeight) / parseFloat(c.fontSize) }; });
  await seg(page, "seg-font", "Bezszeryfowy"); assert.match((await read()).ff, /Roboto/);
  await seg(page, "seg-font", "Szeryfowy"); assert.match((await read()).ff, /Georgia/);
  await seg(page, "seg-lh", "Luźna"); assert.ok(Math.abs((await read()).lh - 2.05) < 0.02);
  await seg(page, "seg-lh", "Ciasna"); assert.ok(Math.abs((await read()).lh - 1.55) < 0.02);
  const before = await page.evaluate(() => window.__resized || 0);
  await seg(page, "seg-margin", "Szerokie");
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("reader-shell")).paddingLeft), "32px");
  await page.waitForFunction((b) => (window.__resized || 0) > b, before);
  await seg(page, "seg-margin", "Wąskie");
});
await step("rozmiar tekstu: A+/A− zmieniają etykietę i trzymają zakres 70–180%", async () => {
  await page.click("#font-up"); assert.equal(await page.textContent("#size-label"), "110%");
  for (let i = 0; i < 12; i++) await page.click("#font-up");
  assert.equal(await page.textContent("#size-label"), "180%");
  for (let i = 0; i < 15; i++) await page.click("#font-down");
  assert.equal(await page.textContent("#size-label"), "70%");
  await page.click("#font-up"); await page.click("#font-up"); await page.click("#font-up");          // 100%
  assert.equal(await page.evaluate(() => window.__fontSize), "100%");
  await page.click("#close-appearance");
});

await step("spis treści: lista rozdziałów, bieżący zaznaczony, wybór przenosi i podpisuje pasek", async () => {
  await page.click("#open-toc"); await page.waitForSelector("#toc-sheet:not(.hidden)");
  assert.deepEqual(await page.locator("#toc-list button").allTextContents(), ["Chapter One", "Chapter Two", "Chapter Three"]);
  assert.equal(await page.getAttribute('#toc-list button[aria-current="true"]', "aria-current"), "true");
  assert.equal((await page.textContent('#toc-list button[aria-current="true"]')), "Chapter One");
  await page.click('#toc-list button:has-text("Chapter Three")');
  await frame(page).locator("h1", { hasText: "Chapter Three" }).waitFor();
  assert.ok(await page.locator("#toc-sheet.hidden").count(), "spis zamyka się po wyborze");
  await page.waitForFunction(() => /Chapter Three/.test(document.getElementById("topbar-chapter").textContent));
  assert.match(await page.textContent("#topbar-chapter"), /Sample Book · Chapter Three/);
  await page.click("#open-toc");
  assert.equal(await page.textContent('#toc-list button[aria-current="true"]'), "Chapter Three");
  await page.goBack();                                                    // Wstecz zamyka spis, nie wychodzi z książki
  await page.waitForSelector("#toc-sheet.hidden", { state: "attached" });
  assert.ok(await page.locator("#reader-view:not(.hidden)").count());
});
await step("suwak postępu: przeciągnięcie pokazuje procent, puszczenie przenosi do miejsca w książce", async () => {
  const slider = page.locator("#progress-slider");
  await slider.evaluate((el) => { el.value = "50"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.match(await page.textContent("#progress-label"), /^50% książki/);
  await slider.evaluate((el) => el.dispatchEvent(new Event("change", { bubbles: true })));
  await frame(page).locator("h1", { hasText: "Chapter Two" }).waitFor();                    // 50% z 3 sekcji → sekcja nr 2
  await slider.evaluate((el) => { el.value = "100"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await frame(page).locator("h1", { hasText: "Chapter Three" }).waitFor();
  await slider.evaluate((el) => { el.value = "0"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await frame(page).locator("h1", { hasText: "Chapter One" }).waitFor();
});
await step("suwak: lokalizacji mniej niż rozdziałów (krótka książka) → skok po rozdziałach, a nie do „początku jedynej lokalizacji”", async () => {
  await page.evaluate(() => { window.__locLen = 1; });                                      // jak w e2e na prawdziwym epub.js: jedna lokalizacja = początek książki
  const slider = page.locator("#progress-slider");
  await slider.evaluate((el) => { el.value = "100"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await frame(page).locator("h1", { hasText: "Chapter Three" }).waitFor();
});
await step("suwak: lokalizacje drobniejsze niż rozdziały → skok z lokalizacji (cfiFromPercentage)", async () => {
  await page.evaluate(() => { window.__locLen = 50; });
  const slider = page.locator("#progress-slider");
  await slider.evaluate((el) => { el.value = "100"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await frame(page).locator("h1", { hasText: "Chapter Two" }).waitFor();                    // atrapa zwraca „cfi-1”
  await page.evaluate(() => { window.__locLen = 0; });
  await slider.evaluate((el) => { el.value = "0"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await frame(page).locator("h1", { hasText: "Chapter One" }).waitFor();
});
await step("ekran nie gaśnie: blokada przy czytaniu, ponowna po powrocie na kartę, zwolnienie po wyjściu", async () => {
  assert.equal(await page.evaluate(() => window.__wake.req), 1, "jedno żądanie po otwarciu książki");
  assert.ok(await page.evaluate(() => !!window.__wake.current));
  await page.evaluate(() => window.__wake.current.release());                                // system zwolnił blokadę (np. po ukryciu karty)
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => window.__wake.req === 2);
});
await step("przycisk Wstecz: tłumaczenie zamyka się osobno, potem czytnik wraca do biblioteki (jedno cofnięcie na warstwę)", async () => {
  await page.evaluate(() => { const b = document.getElementById("close-appearance"); b && null; });
  const pt = await wordPoint(page, "quiet evening"); await page.touchscreen.tap(pt.x, pt.y);
  await page.waitForSelector("#translation-popover:not(.hidden)");
  await page.goBack();
  await page.waitForSelector("#translation-popover.hidden", { state: "attached" });
  assert.ok(await page.locator("#reader-view:not(.hidden)").count(), "po pierwszym cofnięciu nadal czytamy");
  await page.goBack();
  await page.waitForSelector("#reader-view.hidden", { state: "attached" });
  await page.waitForSelector("#library-view:not(.hidden)");
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false);
  assert.equal(await page.evaluate(() => window.__wake.rel >= 2 && !window.__wake.current), true, "blokada ekranu zwolniona po wyjściu z książki");
});
await step("przycisk ← w pasku z otwartymi nakładkami: zamyka wszystko i nie zostawia osieroconych wpisów historii", async () => {
  await page.click(".cover"); await frame(page).locator("h1").waitFor();
  await showChrome(page);
  await page.click("#open-toc"); await page.waitForSelector("#toc-sheet:not(.hidden)");
  await page.click("#close-toc"); await page.click("#open-appearance");
  await page.click("#back-library");
  await page.waitForSelector("#library-view:not(.hidden)");
  assert.ok(await page.locator("#appearance-sheet.hidden").count());
  await page.waitForTimeout(300);
  const depth = await page.evaluate(() => history.state);
  assert.equal(depth, null, "po powrocie do biblioteki bieżący wpis historii jest „czysty”");
});
await step("ustawienie „Nie wygaszaj ekranu” wyłączone → książka nie prosi o blokadę", async () => {
  await page.click("#open-settings"); await page.uncheck("#pref-wake"); await page.click("#close-settings");
  const before = await page.evaluate(() => window.__wake.req);
  await page.click(".cover"); await frame(page).locator("h1").waitFor(); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__wake.req), before);
  await showChrome(page);
  await page.click("#back-library"); await page.waitForSelector("#library-view:not(.hidden)");
  await page.click("#open-settings"); await page.check("#pref-wake"); await page.click("#close-settings");
});
await step("wygląd w kopii zapasowej: zapis i przywrócenie na „czystym” urządzeniu", async () => {
  await page.click("#open-settings"); await page.click("#settings-appearance"); await seg(page, "seg-theme", "Sepia"); await seg(page, "seg-font", "Bezszeryfowy"); await page.click("#close-appearance");
  await page.click("#open-settings");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#backup-light")]);
  const file = path.join(tmp, "k.json"); await dl.saveAs(file);
  const m = JSON.parse(await readFile(file, "utf8"));
  assert.equal(m.settings.appearance.theme, "sepia"); assert.equal(m.settings.appearance.font, "sans");
  const ctx2 = await browser.newContext({ ...pixel }); const p2 = await newPage(ctx2); await p2.goto(origin + "/");
  await p2.waitForSelector("#empty-state:not(.hidden)");
  await p2.click("#open-settings"); await p2.setInputFiles("#backup-input", file);
  await p2.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "sepia");
  assert.equal(await p2.evaluate(() => localStorage.getItem("reup-theme")), "sepia");
  assert.deepEqual(p2.errors, []);
});
await step("brak błędów JS i żądań poza własnym origin", async () => { assert.deepEqual(page.errors, []); assert.deepEqual(page.external, []); });

await finish();
