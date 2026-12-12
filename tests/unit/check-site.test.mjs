import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

const serve = async ({ skip = [], notices = true } = {}) => {
  const html = await readFile("index.html", "utf8");
  const server = http.createServer(async (req, res) => {
    const p = new URL(req.url, "http://x").pathname.replace(/^\/reup\/?/, "") || "index.html";
    if (skip.includes(p)) { res.writeHead(404); return res.end("nie ma"); }
    if (p === "index.html") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(html); }
    if (/^dictionary\/krumeto-(THIRD|LICENSE)/.test(p)) { if (!notices) { res.writeHead(404); return res.end(); } res.writeHead(200); return res.end("tekst"); }
    if (p === "dictionary/krumeto.json") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ count: 3, entries: { a: { m: ["x"] } } })); }
    const f = path.join("public", p);
    if (existsSync(f) && !p.endsWith("/")) { res.writeHead(200, { "Content-Type": p.endsWith(".png") ? "image/png" : p.endsWith(".js") ? "text/javascript" : "application/json" }); return res.end(await readFile(f)); }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, url: `http://127.0.0.1:${server.address().port}/reup/` };
};
// asynchronicznie — serwer testowy działa w tym samym procesie, więc nie wolno go blokować (spawnSync = zakleszczenie)
const check = (url) => new Promise((resolve) => execFile(process.execPath, ["scripts/check-site.mjs", url], { encoding: "utf8", timeout: 20000 }, (err, stdout, stderr) => resolve({ status: err ? (err.code ?? 1) : 0, stdout, stderr })));

test("check-site: poprawna strona (podkatalog /reup/) → same ✓, kod 0", async () => {
  const { server, url } = await serve();
  const r = await check(url); server.close();
  assert.equal(r.status, 0, r.stdout); assert.doesNotMatch(r.stdout, /✗/); assert.match(r.stdout, /słownik Krumeto: OK/); assert.match(r.stdout, /ikona 512x512/);
});
test("check-site: brak manifestu i sw.js → konkretne ✗ z podpowiedziami", async () => {
  const { server, url } = await serve({ skip: ["manifest.webmanifest", "sw.js"] });
  const r = await check(url); server.close();
  assert.notEqual(r.status, 0); assert.match(r.stdout, /Manifest nie jest dostępny/); assert.match(r.stdout, /sw\.js nie jest dostępny/);
});
test("check-site: brak dokumentów licencyjnych wykryty", async () => {
  const { server, url } = await serve({ notices: false });
  const r = await check(url); server.close();
  assert.notEqual(r.status, 0); assert.match(r.stdout, /THIRD_PARTY_NOTICES/); assert.match(r.stdout, /LICENSE-DATA/);
});
test("check-site: strona niedostępna → czytelny komunikat", async () => {
  const r = await check("http://127.0.0.1:1/reup/");
  assert.notEqual(r.status, 0); assert.match(r.stdout, /Strona się nie otwiera/);
});
