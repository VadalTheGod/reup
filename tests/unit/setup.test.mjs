// Schematy baz poniżej są WYMYŚLONE na potrzeby testów — nie wiadomo, jak wygląda prawdziwy plik Krumeto.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import zlib from "node:zlib";

let DatabaseSync, tmp;
before(async () => { try { ({ DatabaseSync } = await import("node:sqlite")); } catch { /* testy zostaną pominięte */ } tmp = await mkdtemp(path.join(tmpdir(), "setup-")); });
const mk = async (name, sql) => { const f = path.join(tmp, name); const db = new DatabaseSync(f); db.exec(sql); db.close(); return f; };

const SCHEMA_A = `CREATE TABLE entries(id INTEGER PRIMARY KEY, lemma TEXT, pos TEXT, lang TEXT, cefr TEXT);
 CREATE TABLE senses(id INTEGER PRIMARY KEY, entry_id INT, gloss TEXT);
 CREATE TABLE translations(id INTEGER PRIMARY KEY, sense_id INT, lang TEXT, text TEXT);
 INSERT INTO entries VALUES (1,'enter','verb','en','A1'),(2,'Haus','noun','de',NULL),(3,'about','prep','en','A1'),(4,'nopl','noun','en',NULL);
 INSERT INTO senses VALUES (1,1,'x'),(2,1,'y'),(3,2,'z'),(4,3,'w'),(5,4,'v');
 INSERT INTO translations(sense_id,lang,text) VALUES (1,'pl','wchodzić'),(2,'pl','wpisywać'),(1,'de','eintreten'),(3,'pl','dom'),(4,'pl','o'),(4,'pl','około'),(5,'de','keine');`;
const SCHEMA_B = `CREATE TABLE entries(id INTEGER PRIMARY KEY, word TEXT, pos TEXT);
 CREATE TABLE translations(id INTEGER PRIMARY KEY, entry_id INT, lang_code TEXT, translation TEXT);
 INSERT INTO entries VALUES (1,'enter','verb'),(2,'about','prep');
 INSERT INTO translations(entry_id,lang_code,translation) VALUES (1,'pol','wchodzić'),(1,'deu','eintreten'),(2,'pol','o');`;
const SCHEMA_X = `CREATE TABLE foo(a,b); CREATE TABLE bar(c,d); INSERT INTO foo VALUES (1,'x');`;

test("automap: schemat A (entries/senses/translations) → tylko angielskie hasła z polskimi tłumaczeniami", async (t) => {
  if (!DatabaseSync) return t.skip();
  const { detectMapping } = await import("../../scripts/lib/automap.mjs"); const { readRecords } = await import("../../scripts/lib/sqlite.mjs");
  const f = await mk("a.sqlite", SCHEMA_A); const db = new DatabaseSync(f, { readOnly: true });
  const m = detectMapping(db); assert.ok(!m.error, m.error);
  const rows = readRecords(db, m.query);
  assert.deepEqual(rows.map((r) => `${r.word}:${r.meaning}`), ["enter:wchodzić", "enter:wpisywać", "about:o", "about:około"]);
  assert.equal(rows[0].level, "A1"); db.close();
});
test("automap: schemat B (entry_id, lang_code='pol')", async (t) => {
  if (!DatabaseSync) return t.skip();
  const { detectMapping } = await import("../../scripts/lib/automap.mjs"); const { readRecords } = await import("../../scripts/lib/sqlite.mjs");
  const db = new DatabaseSync(await mk("b.sqlite", SCHEMA_B), { readOnly: true });
  const m = detectMapping(db); assert.ok(!m.error, m.error);
  assert.deepEqual(readRecords(db, m.query).map((r) => `${r.word}:${r.meaning}`), ["enter:wchodzić", "about:o"]); db.close();
});
test("automap: schemat nierozpoznawalny → błąd z opisem, bez zgadywania", async (t) => {
  if (!DatabaseSync) return t.skip();
  const { detectMapping } = await import("../../scripts/lib/automap.mjs");
  const db = new DatabaseSync(await mk("x.sqlite", SCHEMA_X), { readOnly: true });
  assert.match(detectMapping(db).error, /Nie rozpoznano tabel/); db.close();
});
test("automap: brak wartości „pl” w danych → błąd z przykładowymi wartościami", async (t) => {
  if (!DatabaseSync) return t.skip();
  const { detectMapping } = await import("../../scripts/lib/automap.mjs");
  const db = new DatabaseSync(await mk("nopl.sqlite", SCHEMA_B.replaceAll("'pol'", "'xx'")), { readOnly: true });
  assert.match(detectMapping(db).error, /język polski[\s\S]*xx/); db.close();
});

const setup = (args) => spawnSync(process.execPath, ["--no-warnings", "scripts/setup.mjs", ...args], { encoding: "utf8" });
test("setup: .sqlite.zst → rozpakowanie, mapping, krumeto.json, licencje, SOURCE.json (bez npm i bez startu)", async (t) => {
  if (!DatabaseSync || typeof zlib.zstdCompressSync !== "function") return t.skip("brak node:sqlite lub zstd w Node");
  const dl = await mkdtemp(path.join(tmpdir(), "dl-")), data = await mkdtemp(path.join(tmpdir(), "data-")), out = await mkdtemp(path.join(tmpdir(), "out-"));
  const raw = await mk("src.sqlite", SCHEMA_A);
  await writeFile(path.join(dl, "krumeto-data-2026-10-25.sqlite.zst"), zlib.zstdCompressSync(await readFile(raw)));
  await writeFile(path.join(dl, "LICENSE-DATA.md"), "attribution"); await writeFile(path.join(dl, "THIRD_PARTY_NOTICES.txt"), "notices");
  const r = setup([path.join(dl, "krumeto-data-2026-10-25.sqlite.zst"), "--data-dir", data, "--out", out, "--no-install", "--no-start"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const built = JSON.parse(await readFile(path.join(out, "krumeto.json"), "utf8"));
  assert.deepEqual(Object.keys(built.entries).sort(), ["about", "enter"]);
  assert.deepEqual(built.entries.enter.m, ["wchodzić", "wpisywać"]);
  assert.equal(built.meta.license, "CC BY-SA 4.0"); assert.equal(built.meta.file, "krumeto-data-2026-10-25.sqlite.zst");
  const files = await readdir(out);
  assert.ok(files.includes("krumeto-LICENSE-DATA.md") && files.includes("krumeto-THIRD_PARTY_NOTICES.txt"));
  assert.match(r.stdout, /SHA-256/);
});
test("setup: nierozpoznany schemat → kod 2, schema-report.txt, nic nie zbudowane", async (t) => {
  if (!DatabaseSync) return t.skip();
  const data = await mkdtemp(path.join(tmpdir(), "data-")), out = await mkdtemp(path.join(tmpdir(), "out-"));
  const r = setup([await mk("x2.sqlite", SCHEMA_X), "--data-dir", data, "--out", out, "--no-install", "--no-start"]);
  assert.equal(r.status, 2);
  assert.match(await readFile(path.join(data, "schema-report.txt"), "utf8"), /## table foo/);
  assert.deepEqual(await readdir(out), []);
});
test("setup: brak argumentu i nieistniejący plik → czytelne błędy", () => {
  assert.match(setup([]).stderr, /Podaj ścieżkę/);
  assert.match(setup(["/nie/ma/takiego.zst"]).stderr, /Nie znaleziono pliku/);
});
