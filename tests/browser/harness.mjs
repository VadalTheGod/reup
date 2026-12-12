// Wspólne elementy testów przeglądarkowych: serwer statyczny (jak Vite w trybie dev, z atrapami epubjs/idb),
// otwieranie stron z zapisem błędów oraz kliknięcie w środek słowa.
import http from "node:http";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

let pw;
try { pw = await import("playwright"); } catch { pw = await import("@playwright/test"); }
export const { chromium, devices } = pw;

const JSZIP_CANDIDATES = [process.env.JSZIP_PATH, "node_modules/jszip/dist/jszip.min.js", "/home/claude/.npm-global/lib/node_modules/docx/node_modules/jszip/dist/jszip.min.js"].filter(Boolean);
const jszipPath = JSZIP_CANDIDATES.find((f) => existsSync(f));

export async function start() {
  const dictDir = await mkdtemp(path.join(tmpdir(), "dict-"));
  const b = spawnSync(process.execPath, ["scripts/build-dictionary.mjs", "--src", "tests/fixtures/krumeto-sample", "--out", dictDir], { encoding: "utf8" });
  assert.equal(b.status, 0, b.stderr);
  // prawdziwe formy odmienione (jak z bazy Krumeto) — fixtures JSON ich nie mają, więc dopisujemy kilka do słownika testowego
  const kf = path.join(dictDir, "krumeto.json");
  const kd = JSON.parse(await readFile(kf, "utf8"));
  kd.forms = { entered: "enter|past", things: "thing|pl", gone: "go|pp" };
  for (const [w, z] of Object.entries({ enter: 44, go: 55, stop: 46, happy: 52, city: 53, child: 54, man: 56, run: 51, quick: 47, use: 50, see: 55, new: 54, thing: 56, remember: 45, suitable: 38, find: 52 })) if (kd.entries[w]) kd.entries[w].z = z;   // zipf ×10 — przedziały trudności Rozgrzewki
  await writeFile(kf, JSON.stringify(kd));
  assert.ok(jszipPath, "brak jszip (npm install albo JSZIP_PATH)");

  // W trybie dev Vite wstrzykuje CSS sam; tu robimy to <linkiem>, a import CSS z JS zamieniamy na pusty moduł.
  const IMPORTMAP = `<script type="importmap">{"imports":{"epubjs":"/fakes/epubjs.js","idb":"/fakes/idb.js","jszip":"/vendor/jszip.js"}}</script><link rel="stylesheet" href="/src/style.css">`;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    const send = (code, type, body) => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
    try {
      if (u.pathname === "/" || u.pathname === "/index.html") return send(200, "text/html; charset=utf-8", (await readFile("index.html", "utf8")).replace("<head>", "<head>" + IMPORTMAP));
      if (u.pathname === "/src/main.js") return send(200, "text/javascript", (await readFile("src/main.js", "utf8")).replaceAll("import.meta.env.PROD", "false")); // jak Vite w trybie dev
      if (u.pathname === "/src/style.css") return req.headers["sec-fetch-dest"] === "script" ? send(200, "text/javascript", "export default ''") : send(200, "text/css", await readFile("src/style.css"));
      if (u.pathname.startsWith("/src/") && u.pathname.endsWith(".js")) return send(200, "text/javascript", await readFile(u.pathname.slice(1)));
      if (u.pathname.startsWith("/fakes/")) return send(200, "text/javascript", await readFile("tests/browser" + u.pathname));
      if (u.pathname === "/vendor/jszip.js") return send(200, "text/javascript", `const module = { exports: {} }; const exports = module.exports;\n${await readFile(jszipPath, "utf8")}\n;export default module.exports;`);   // prawdziwy JSZip (UMD → ESM)
      if (u.pathname === "/dictionary/krumeto.json") return send(200, "application/json", await readFile(path.join(dictDir, "krumeto.json")));
      if (u.pathname === "/dictionary/own.json") {            // do bazy własnej dopisujemy wpis „automatyczny” (jak uzupełnienie z analizy książki) i jego formę
      const own = JSON.parse(await readFile("tests/fixtures/own-base.json", "utf8"));
      own.entries.push({ word: "garden", translations: ["ogród"], pos: ["noun"], auto: true, forms: [{ form: "gardens", code: "pl" }] });
      return send(200, "application/json", JSON.stringify(own));
    }
      if (u.pathname === "/manifest.webmanifest") return send(200, "application/manifest+json", await readFile("public/manifest.webmanifest"));
      if (u.pathname.startsWith("/icons/")) return send(200, "image/png", await readFile("public" + u.pathname));
    } catch { /* spadnie do 404 */ }
    send(404, "text/plain", "not found");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();

  let failed = 0;
  const step = async (name, fn) => { try { await fn(); console.log(`ok   - ${name}`); } catch (e) { failed++; console.log(`FAIL - ${name}\n       ${String(e.message).split("\n")[0]}`); } };
  const newPage = async (ctx) => {
    const page = await ctx.newPage();
    page.errors = []; page.external = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
    page.on("request", (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith("data:") && !r.url().startsWith("about:") && !r.url().startsWith("blob:")) page.external.push(r.url()); });
    page.on("dialog", (d) => d.accept());
    return page;
  };
  const finish = async () => { await browser.close(); server.close(); console.log(failed ? `\n${failed} kroków nie przeszło.` : "\nWszystkie kroki przeszły."); process.exit(failed ? 1 : 0); };
  return { origin, browser, step, newPage, finish, get failed() { return failed; } };
}

/** Prawdziwe kliknięcie myszą w środek podanego słowa (przez prawdziwe caretRangeFromPoint w iframe). */
export async function clickWord(pg, word, charOffset = 2) {
  const { x, y } = await wordPoint(pg, word, charOffset);
  await pg.mouse.click(x, y);
}
/** Współrzędne (na stronie) środka znaku `charOffset` wewnątrz `word`. */
export async function wordPoint(pg, word, charOffset = 2) {
  const para = pg.frameLocator("#epub-viewer iframe").locator("p, h1", { hasText: word }).first();
  await para.scrollIntoViewIfNeeded();
  const pt = await para.evaluate((p, [w, off]) => {
    const t = [...p.childNodes].find((n) => n.nodeType === 3 && n.data.includes(w));
    const i = t.data.indexOf(w) + off; const r = p.ownerDocument.createRange(); r.setStart(t, i); r.setEnd(t, i + 1);
    const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, [word, charOffset]);
  const box = await pg.locator("#epub-viewer iframe").boundingBox();
  return { x: box.x + pt.x, y: box.y + pt.y };
}

/** Dotknięcie stopki z postępem (poza tekstem): przywołuje górny pasek, gdy czytamy bez pasków (przy widocznym pasku stopka służy suwakowi). */
export async function tapFooter(pg) {
  const b = await pg.locator(".reader-footer").boundingBox();
  await pg.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
}

/**
 * Przywołuje górny pasek dotknięciem stopki i czeka, aż się pojawi. Tuż po wejściu w pełny ekran przeglądarka bywa „połyka”
 * pierwsze dotknięcie, więc ponawiamy (jak zrobiłby użytkownik).
 */
export async function revealChrome(pg) {
  for (let attempt = 0; attempt < 6; attempt++) {
    if (!(await pg.evaluate(() => document.body.classList.contains("immersive")))) return;
    await pg.waitForTimeout(attempt === 0 ? 600 : 350);
    await tapFooter(pg);
    await pg.waitForTimeout(250);
  }
  await pg.waitForFunction(() => !document.body.classList.contains("immersive"), null, { timeout: 5000 });
}

/** Wyłącza „Rozgrzewkę” (domyślnie włączona) w ustawieniach — testy czytnika nie mają jej przechodzić przy każdym otwarciu książki. */
export async function noGate(pg) {
  await pg.click("#open-settings"); await pg.waitForSelector("#settings-sheet:not(.hidden)");
  await pg.uncheck("#quiz-enabled"); await pg.click("#close-settings");
  await pg.waitForSelector("#settings-sheet.hidden", { state: "attached" });
}
