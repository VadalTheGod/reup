// Regresja: Service Worker musi zwracać z pamięci podręcznej skrypty i style (atrybut crossorigin, jak w buildzie Vite), także gdy serwer
// wysyła „Vary: Origin” (tak robi serwer podglądu Vite; hosty bywają podobne). Zasoby pierwszego wejścia trafiają do pamięci tylko przez
// jawne pobranie przez SW (wiadomość cache-urls), a dopasowanie przy zmienionym nagłówku Origin zawodziło — strona offline była pusta.
import http from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const SW = await readFile("public/sw.js", "utf8");
const HTML = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" crossorigin href="/assets/a.css"></head><body><h1 id="h">strona</h1>
<script type="module" crossorigin src="/assets/a.js"></script></body></html>`;
const JS = `window.__loaded = true; const reg = await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready;
reg.active.postMessage({ type: "cache-urls", urls: [location.href, "/assets/a.js", "/assets/a.css"].map((u) => new URL(u, location.href).href) });
window.__ready = true;`;

let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`ok   - ${name}`); } catch (e) { failed++; console.log(`FAIL - ${name}\n       ${String(e.message).split("\n")[0]}`); } };

const VARIANTS = [
  ["bez nagłówka Vary", {}],
  ["Vary: Origin (jak serwer podglądu Vite)", { vary: "Origin", "access-control-allow-origin": "*" }],
  ["Vary: Accept-Encoding (typowy host ze skompresowanymi plikami)", { vary: "Accept-Encoding" }],
  ["Vary: Origin, Accept-Encoding", { vary: "Origin, Accept-Encoding", "access-control-allow-origin": "*" }]
];
const browser = await chromium.launch();
for (const [name, extra] of VARIANTS) {
  await step(`offline: skrypt i style z pamięci podręcznej — ${name}`, async () => {
    const server = http.createServer((req, res) => {
      const p = new URL(req.url, "http://x").pathname, h = (type) => ({ "content-type": type, ...extra });
      if (p === "/sw.js") { res.writeHead(200, h("text/javascript")); return res.end(SW); }
      if (p === "/assets/a.js") { res.writeHead(200, h("text/javascript")); return res.end(JS); }
      if (p === "/assets/a.css") { res.writeHead(200, h("text/css")); return res.end("h1{color:red}"); }
      res.writeHead(200, h("text/html")); res.end(HTML);
    }).listen(0);
    const ctx = await browser.newContext(), page = await ctx.newPage();
    try {
      await page.goto(`http://localhost:${server.address().port}/`);
      await page.waitForFunction(() => window.__ready === true);
      await page.waitForFunction(async () => (await (await caches.open((await caches.keys())[0])).keys()).length >= 3, null, { timeout: 10000 });
      await ctx.setOffline(true);
      await page.reload();
      await page.waitForFunction(() => window.__loaded === true, null, { timeout: 5000 });
      assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("h")).color), "rgb(255, 0, 0)", "style nie załadowały się offline");
    } finally { await ctx.close(); server.close(); }
  });
}
await browser.close();
if (failed) { console.log(`\n${failed} kroków nie przeszło.`); process.exit(1); }
console.log("\nWszystkie kroki przeszły.");
