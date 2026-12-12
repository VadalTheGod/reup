// Schemat bazy poniżej jest WYMYŚLONY na potrzeby testów (nie jest strukturą Krumeto).
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, cp } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

let src, out, hasSqlite = true;
before(async () => {
  src = await mkdtemp(path.join(tmpdir(), "sq-src-")); out = await mkdtemp(path.join(tmpdir(), "sq-out-"));
  let mod; try { mod = await import("node:sqlite"); } catch { hasSqlite = false; return; }
  const db = new mod.DatabaseSync(path.join(src, "krumeto.sqlite"));
  db.exec(`CREATE TABLE words(id INTEGER PRIMARY KEY, lang TEXT, word TEXT, pos TEXT, level TEXT);
           CREATE TABLE translations(id INTEGER PRIMARY KEY, word_id INT, lang TEXT, text TEXT);`);
  const w = db.prepare("INSERT INTO words VALUES (?,?,?,?,?)"), t = db.prepare("INSERT INTO translations(word_id,lang,text) VALUES (?,?,?)");
  w.run(1, "en", "Enter", "verb", "A1"); t.run(1, "pl", "wchodzić"); t.run(1, "pl", "wpisywać"); t.run(1, "de", "eintreten");
  w.run(2, "en", "about", "prep", "A1"); t.run(2, "pl", "o"); t.run(2, "pl", "około");
  w.run(3, "en", "nopl", "noun", null); t.run(3, "de", "keine");           // brak tłumaczenia PL → nie trafia do wyniku
  w.run(4, "de", "Haus", "noun", null); t.run(4, "pl", "dom");             // niewłaściwy język źródłowy
  db.close();
  await writeFile(path.join(src, "mapping.json"), JSON.stringify({ file: "krumeto.sqlite", query: "SELECT w.word AS word, t.text AS meaning, w.pos AS pos, w.level AS level FROM words w JOIN translations t ON t.word_id = w.id WHERE w.lang='en' AND t.lang='pl' ORDER BY w.id, t.id" }));
  await writeFile(path.join(src, "SOURCE.json"), JSON.stringify({ name: "FIXTURE", license: "CC BY-SA 4.0" }));
});
const run = (script, args) => spawnSync(process.execPath, ["--no-warnings", script, ...args], { encoding: "utf8" });

test("build-dictionary: import z SQLite przez zapytanie z mapping.json (tylko EN→PL, scalone znaczenia)", async (t) => {
  if (!hasSqlite) return t.skip("brak node:sqlite");
  const r = run("scripts/build-dictionary.mjs", ["--src", src, "--out", out]);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(await readFile(path.join(out, "krumeto.json"), "utf8"));
  assert.deepEqual(Object.keys(data.entries).sort(), ["about", "enter"]);
  assert.deepEqual(data.entries.enter, { m: ["wchodzić", "wpisywać"], p: ["verb"], l: "A1" });
  assert.equal(data.meta.license, "CC BY-SA 4.0");
});
test("inspect-dictionary: wypisuje tabele, kolumny i liczby wierszy", async (t) => {
  if (!hasSqlite) return t.skip("brak node:sqlite");
  const r = run("scripts/inspect-dictionary.mjs", [path.join(src, "krumeto.sqlite")]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /table translations .*\(7 wierszy\)/);
  assert.match(r.stdout, /kolumny: id INTEGER, word_id INT, lang TEXT, text TEXT/);
});
test("brak mapping.json → czytelny komunikat z instrukcją, bez zgadywania schematu", async (t) => {
  if (!hasSqlite) return t.skip("brak node:sqlite");
  const only = await mkdtemp(path.join(tmpdir(), "sq-nomap-"));
  await cp(path.join(src, "krumeto.sqlite"), path.join(only, "krumeto.sqlite"));
  const r = run("scripts/build-dictionary.mjs", ["--src", only, "--out", out]);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /inspect-dictionary/); assert.match(r.stderr, /mapping/);
});
test("zapytanie bez wymaganych kolumn lub nie-SELECT jest odrzucane", async (t) => {
  if (!hasSqlite) return t.skip("brak node:sqlite");
  for (const [query, re] of [["SELECT word FROM words", /„word” i „meaning”/], ["DELETE FROM words", /SELECT/]]) {
    const d = await mkdtemp(path.join(tmpdir(), "sq-bad-"));
    await cp(path.join(src, "krumeto.sqlite"), path.join(d, "krumeto.sqlite"));
    await writeFile(path.join(d, "mapping.json"), JSON.stringify({ query }));
    const r = run("scripts/build-dictionary.mjs", ["--src", d, "--out", out]);
    assert.notEqual(r.status, 0); assert.match(r.stderr, re);
  }
});

test("duża baza (200 tys. wierszy) nie przekracza limitu stosu (regresja: push(...rows))", async (t) => {
  if (!hasSqlite) return t.skip("brak node:sqlite");
  const { DatabaseSync } = await import("node:sqlite");
  const d = await mkdtemp(path.join(tmpdir(), "sq-big-"));
  const db = new DatabaseSync(path.join(d, "big.sqlite"));
  db.exec("CREATE TABLE words(word TEXT, meaning TEXT); BEGIN;");
  const ins = db.prepare("INSERT INTO words VALUES (?, ?)");
  for (let i = 0; i < 200000; i++) ins.run(`w${String.fromCharCode(97 + (i % 26))}${i}x`.replace(/\d/g, (c) => "abcdefghij"[c]), `znaczenie ${i}`);
  db.exec("COMMIT;"); db.close();
  await writeFile(path.join(d, "mapping.json"), JSON.stringify({ query: "SELECT word, meaning FROM words" }));
  const o = await mkdtemp(path.join(tmpdir(), "sq-bigout-"));
  const r = run("scripts/build-dictionary.mjs", ["--src", d, "--out", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(await readFile(path.join(o, "krumeto.json"), "utf8")).count > 100000);
});
