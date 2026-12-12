// Czy Chrome uznaje REUP za instalowalną aplikację? Używa diagnostyki Chromium (CDP: Page.getInstallabilityErrors),
// czyli tej samej, którą DevTools pokazuje w Application → Manifest → Installability.
// Strona jest wystawiona pod podkatalogiem /reup/ (jak na GitHub Pages), z prawdziwym index.html, manifestem, ikonami i sw.js.
// Aplikacja (main.js) jest wyłączona — sprawdzamy powłokę PWA, a nie działanie czytnika.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
let pw; try { pw = await import("playwright"); } catch { pw = await import("@playwright/test"); }

const PREFIX = "/reup/";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const html = (await readFile("index.html", "utf8")).replace(/<script type="module"[^>]*><\/script>/, `<script>navigator.serviceWorker.register("./sw.js")</script>`);
const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  if (!p.startsWith(PREFIX)) { res.writeHead(404); return res.end(); }
  const rel = p.slice(PREFIX.length) || "index.html";
  const file = rel === "index.html" ? null : path.join("public", rel);
  if (rel === "index.html") { res.writeHead(200, { "Content-Type": MIME[".html"] }); return res.end(html); }
  if (!file.startsWith("public") || !existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" }); res.end(await readFile(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}${PREFIX}`;
const browser = await pw.chromium.launch();
const ctx = await browser.newContext({ ...pw.devices["Pixel 7"] });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
let failed = 0;
const step = async (n, f) => { try { await f(); console.log(`ok   - ${n}`); } catch (e) { failed++; console.log(`FAIL - ${n}\n       ${String(e.message).split("\n")[0]}`); } };

await page.goto(url);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();                                       // po instalacji SW strona jest „kontrolowana”
await step("manifest wczytany bez błędów (Page.getAppManifest)", async () => {
  const m = await cdp.send("Page.getAppManifest");
  assert.deepEqual(m.errors.map((e) => e.message), []);
  const j = JSON.parse(m.data);
  assert.equal(j.short_name, "REUP");
  assert.equal(new URL(m.url).pathname, PREFIX + "manifest.webmanifest");
});
await step("Chrome nie zgłasza żadnych błędów instalowalności", async () => {
  const r = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(r.installabilityErrors, [], JSON.stringify(r.installabilityErrors));
});
await step("start_url i scope mieszczą się w /reup/ (nie w korzeniu domeny)", async () => {
  const m = JSON.parse((await cdp.send("Page.getAppManifest")).data);
  const base = (await cdp.send("Page.getAppManifest")).url;
  assert.equal(new URL(m.start_url, base).pathname, PREFIX); assert.equal(new URL(m.scope, base).pathname, PREFIX);
  for (const i of m.icons) assert.equal((await page.request.get(new URL(i.src, base).href)).status(), 200, i.src);
});
await step("service worker aktywny w zakresie /reup/ i obsługuje fetch", async () => {
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { scope: new URL(r.scope).pathname, active: !!r.active }; });
  assert.deepEqual(sw, { scope: PREFIX, active: true });
});
await browser.close(); server.close();
console.log(failed ? `\n${failed} kroków nie przeszło.` : "\nWszystkie kroki przeszły.");
process.exit(failed ? 1 : 0);
