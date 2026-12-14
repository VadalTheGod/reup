// Testy na prawdziwych epub.js i idb (zbudowana aplikacja). Pierwszy przebieg na GitHubie może ujawnić różnice względem atrap używanych w tests/browser —
// wtedy komunikat błędu z zakładki Actions pokazuje, co poprawić.
// Zakres: import EPUB, otwarcie książki, zapis pozycji, tłumaczenie słowa, offline, okładki, spis treści, motyw, suwak, diagnostyka.
import { test, expect } from "@playwright/test";
import { buildSampleEpub } from "../helpers/make-epub.mjs";

const epub = buildSampleEpub({ title: "Sample Book", author: "Test Author" });
// „Rozgrzewka” jest domyślnie włączona — testy czytnika wyłączają ją w ustawieniach przed otwarciem książki
const noGate = async (page) => { await page.click("#open-settings"); await page.uncheck("#quiz-enabled"); await page.click("#close-settings"); };
const viewer = (page) => page.frameLocator("#epub-viewer iframe").first();

async function clickWord(page, word) {
  const para = viewer(page).locator("p", { hasText: word }).first();
  await para.waitFor();
  const pt = await para.evaluate((p, w) => {
    const t = [...p.childNodes].find((n) => n.nodeType === 3 && n.data.includes(w));
    const i = t.data.indexOf(w) + 2, r = p.ownerDocument.createRange(); r.setStart(t, i); r.setEnd(t, i + 1);
    const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, word);
  const box = await page.locator("#epub-viewer iframe").first().boundingBox();
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
}

test("import → otwarcie → tłumaczenie → pozycja przetrwa odświeżenie", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles("#file-input", { name: "sample.epub", mimeType: "application/epub+zip", buffer: epub });
  await expect(page.locator(".book-title")).toHaveText("Sample Book");
  await noGate(page);
  await page.click(".cover");
  await expect(page.locator("#reader-view")).toBeVisible();
  await expect(viewer(page).locator("h1")).toContainText("Chapter One");

  await clickWord(page, "quiet evening");                     // „quiet” → baza własna
  await expect(page.locator("#translation-popover")).toBeVisible();
  await expect(page.locator("#translation-result")).toContainText("Baza własna");
  await expect(page.locator("#translation-result")).toContainText("cichy");

  await page.click("#close-translation");
  await page.click("#next-page");
  await page.waitForTimeout(800);                             // zapis pozycji jest opóźniony o 300 ms
  await page.click("#back-library");
  const before = await page.locator(".progress-text").textContent();
  await page.reload();
  await expect(page.locator(".progress-text")).toHaveText(before);
});

test("offline: po pierwszym wczytaniu aplikacja i biblioteka działają bez sieci", async ({ page, context }) => {
  await page.goto("/");
  await page.setInputFiles("#file-input", { name: "sample.epub", mimeType: "application/epub+zip", buffer: epub });
  await expect(page.locator(".book-card")).toHaveCount(1);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => {                    // Service Worker dogrywa zasoby w tle; największy (skrypt aplikacji) zapisuje się na końcu
    const name = (await caches.keys()).find((k) => k.startsWith("reup-"));
    if (!name) return false;
    const cached = new Set((await (await caches.open(name)).keys()).map((r) => r.url));
    const need = [new URL("./", document.baseURI).href, new URL("dictionary/own.json", document.baseURI).href,
      ...[...document.querySelectorAll('script[src], link[rel="stylesheet"]')].map((e) => e.src || e.href)];
    return need.every((u) => cached.has(u));                  // dopiero wtedy odcinamy sieć (wcześniej test ścigał się z zapisem pliku JS)
  }, null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".book-card")).toHaveCount(1);
  await noGate(page);
  await page.click(".cover");
  await expect(viewer(page).locator("h1")).toContainText("Chapter");
  await clickWord(page, "quiet evening");
  await expect(page.locator("#translation-result")).toContainText("cichy");
});

test("okładka z prawdziwego epub.js (book.coverUrl) i duplikaty po odcisku pliku", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles("#file-input", { name: "a.epub", mimeType: "application/epub+zip", buffer: epub });
  await expect(page.locator(".book-card .cover-img")).toBeVisible();          // jeśli tu pada: sprawdź book.coverUrl() w src/main.js (extractCover)
  await page.setInputFiles("#file-input", { name: "b.epub", mimeType: "application/epub+zip", buffer: epub });
  await expect(page.locator("#toast")).toContainText("Ta książka jest już w bibliotece.");
  await expect(page.locator(".book-card")).toHaveCount(1);
});

test("spis treści, motyw czarny i skok suwakiem działają na prawdziwym epub.js", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles("#file-input", { name: "sample.epub", mimeType: "application/epub+zip", buffer: epub });
  await expect(page.locator(".book-card")).toHaveCount(1);
  await noGate(page);
  await page.click(".cover");
  await expect(viewer(page).locator("h1")).toContainText("Chapter One");

  await page.click("#open-toc");                                                           // spis treści z prawdziwej nawigacji EPUB
  await expect(page.locator("#toc-list button")).toHaveText(["Chapter One", "Chapter Two", "Chapter Three"]);
  await page.click('#toc-list button:has-text("Chapter Two")');
  await expect(viewer(page).locator("h1")).toContainText("Chapter Two");
  await expect(page.locator("#topbar-chapter")).toContainText("Chapter Two");

  await page.click("#open-appearance");                                                    // motyw stosowany do dokumentu książki (rendition.getContents)
  await page.click('#seg-theme button:has-text("Czarny")');
  await expect.poll(() => viewer(page).locator("body").evaluate((b) => getComputedStyle(b).backgroundColor)).toBe("rgb(0, 0, 0)");
  await page.click("#close-appearance");

  await page.locator("#progress-slider").evaluate((el) => { el.value = "100"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await expect(viewer(page).locator("h1")).toContainText("Chapter Three", { timeout: 20_000 });
});

test("diagnostyka na zbudowanej aplikacji: Service Worker, liczniki bazy z prawdziwego idb, słownik", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles("#file-input", { name: "sample.epub", mimeType: "application/epub+zip", buffer: epub });
  await expect(page.locator(".book-card")).toHaveCount(1);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.click("#open-settings");
  await page.click("#diag-show");
  const report = page.locator("#diag-text");
  await expect(report).toBeVisible();
  await expect(report).toHaveValue(/Książek: 1, plików: 1/);
  await expect(report).toHaveValue(/Baza IndexedDB: wersja 4/);
  await expect(report).toHaveValue(/Service Worker: aktywny/);
  await expect(report).toHaveValue(/Baza własna: ready/);
  await expect(report).not.toHaveValue(/Sample Book/);
});
