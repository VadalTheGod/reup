// Test w prawdziwym Chromium: wyszukiwanie lokalne + działanie offline (service worker).
// Uruchom: npm run test:browser   (wymaga zainstalowanego Playwright i przeglądarki: npx playwright install chromium)
import http from "node:http";
import { mkdtemp, cp, readFile, copyFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = await import("@playwright/test")); }

const root = await mkdtemp(path.join(tmpdir(), "site-"));
await cp("public", root, { recursive: true });
await mkdir(path.join(root, "src"), { recursive: true });
for (const f of ["dictionary.js", "lemma.js", "phrases.js", "wiki.js", "quiz.js", "offline.js"]) await copyFile(path.join("src", f), path.join(root, "src", f));
await copyFile("tests/browser/page.html", path.join(root, "index.html"));
const b = spawnSync(process.execPath, ["scripts/build-dictionary.mjs", "--src", "tests/fixtures/krumeto-sample", "--out", path.join(root, "dictionary")], { encoding: "utf8" });
assert.equal(b.status, 0, b.stderr);

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".txt": "text/plain" };
let swSuffix = "";   // symulacja nowej wersji aplikacji: zmieniamy treść sw.js
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.join(root, rel);
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  res.end(rel === "/sw.js" ? (await readFile(file, "utf8")) + swSuffix : await readFile(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const external = [];
page.on("request", (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith("data:")) external.push(r.url()); });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`ok   - ${name}`); } catch (e) { failed++; console.log(`FAIL - ${name}\n       ${e.message}`); } };

await page.goto(origin + "/");
await page.waitForFunction(() => window.__swDone === true, null, { timeout: 15000 });

await step("online: słownik wczytany (Krumeto + własna)", async () => {
  const st = await page.evaluate(() => window.__dict.state);
  assert.equal(st.krumeto.status, "ready"); assert.equal(st.own.status, "ready");
});
await step("online: Service Worker zarejestrowany i aktywny", async () => {
  assert.equal(await page.evaluate(() => window.__swOk), true);
  assert.ok(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active));
});
await step("online: wyszukiwanie (własna → Krumeto, formy odmienione)", async () => {
  const r = await page.evaluate(() => ({ a: window.__lookup("enter"), b: window.__lookup("stop"), c: window.__lookup("entered") }));
  assert.deepEqual(r.a, ["own:enter:wejść"]);
  assert.deepEqual(r.b, ["krumeto:stop:zatrzymać"]);
  assert.deepEqual(r.c, ["krumeto:enter:wchodzić"]);   // „entered” → forma podstawowa z Krumeto
});
await step("zasoby aplikacji trafiły do cache", async () => {
  // SW dogrywa zasoby asynchronicznie po wiadomości od strony — czekamy do 20 s.
  const keys = await page.evaluate(async () => {
    const list = async () => { const c = await caches.open("reup-v0.5.7"); return (await c.keys()).map((r) => new URL(r.url).pathname); };
    for (let i = 0; i < 200; i++) { const k = await list(); if (k.includes("/dictionary/krumeto.json") && k.includes("/src/lemma.js")) return k; await new Promise((r) => setTimeout(r, 100)); }
    return list();
  });
  for (const p of ["/dictionary/krumeto.json", "/dictionary/own.json", "/src/dictionary.js", "/src/lemma.js"]) assert.ok(keys.includes(p), `brak w cache: ${p} (jest: ${keys})`);
  // ten sam warunek „wszystko w cache” co w teście e2e (tests/e2e/app.spec.mjs): strona, own.json oraz każdy skrypt i arkusz stylów, które strona załadowała
  const all = await page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith("reup-"));
    const cached = new Set((await (await caches.open(name)).keys()).map((r) => r.url));
    const need = [new URL("./", document.baseURI).href, new URL("dictionary/own.json", document.baseURI).href,
      ...[...document.querySelectorAll('script[src], link[rel="stylesheet"]')].map((e) => e.src || e.href)];
    return { ok: need.every((u) => cached.has(u)), missing: need.filter((u) => !cached.has(u)) };
  });
  assert.equal(all.ok, true, `brak w cache: ${all.missing.join(", ")}`);
});

await step("aktualizacja: nowa wersja czeka, aplikacja zgłasza „Dostępna nowa wersja”, a po zatwierdzeniu się przeładowuje", async () => {
  assert.equal(await page.evaluate(() => window.__updateReady === true), false, "pierwsza instalacja nie jest aktualizacją");
  swSuffix = "\n// nowa wersja";
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.waitForFunction(() => window.__updateReady === true, null, { timeout: 15000 });
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.evaluate(() => window.__applyUpdate())]);
  await page.waitForFunction(() => window.__swDone === true, null, { timeout: 15000 });
});

// Prawdziwy brak sieci: serwer zamknięty.
await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
await context.setOffline(true);
await page.reload({ waitUntil: "load" }).catch((e) => { throw new Error("reload offline nie powiódł się: " + e.message); });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });

await step("OFFLINE: strona i słownik wczytują się z cache", async () => {
  const st = await page.evaluate(() => window.__dict.state);
  assert.equal(st.krumeto.status, "ready"); assert.equal(st.own.status, "ready");
});
await step("OFFLINE: wyszukiwanie działa w obu bazach", async () => {
  const r = await page.evaluate(() => ({ a: window.__lookup("book"), b: window.__lookup("stop"), c: window.__lookup("about") }));
  assert.ok(r.a[0].startsWith("own:book"));
  assert.deepEqual(r.b, ["krumeto:stop:zatrzymać"]);
  assert.ok(r.c[0].startsWith("krumeto:about"));
});
await step("żadnych żądań poza własnym origin", async () => assert.deepEqual(external, []));
await step("brak błędów JS na stronie", async () => assert.deepEqual(errors, []));

await browser.close();
console.log(failed ? `\n${failed} kroków nie przeszło.` : "\nWszystkie kroki przeszły.");
process.exit(failed ? 1 : 0);
