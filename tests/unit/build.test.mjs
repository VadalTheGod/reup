import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { normalizeEntry, buildCompact, recordsFromJson, MAX_MEANINGS } from "../../scripts/lib/build.mjs";

const FIX = path.resolve("tests/fixtures/krumeto-sample");

test("normalizeEntry: format v0.1 i warianty nazw pól", () => {
  assert.deepEqual(normalizeEntry({ word: "go", meaning: ["iść"], partOfSpeech: ["verb"], level: "A1" }), { word: "go", meanings: ["iść"], pos: ["verb"], level: "A1", url: "", zipf: null });
  assert.deepEqual(normalizeEntry({ en: "dog", pl: "pies" }), { word: "dog", meanings: ["pies"], pos: [], level: "", url: "", zipf: null });
  assert.equal(normalizeEntry(null), null);
  assert.equal(normalizeEntry({ nothing: 1 }), null);
});
test("buildCompact: filtruje, scala duplikaty, ogranicza liczbę znaczeń", () => {
  const recs = [
    { word: "enter", meaning: ["a", "b"], partOfSpeech: ["verb"], level: "A1" },
    { word: "Enter", meaning: ["b", "c"], partOfSpeech: ["noun"] },
    { word: "a bit", meaning: ["x"] }, { word: "Look  After", meaning: ["opiekować się"] }, { word: "a b c d e", meaning: ["z"] }, { word: "empty", meaning: [] }, { word: "1984", meaning: ["r"] }, null,
    { word: "run", meaning: Array.from({ length: 20 }, (_, i) => `m${i}`) }
  ];
  const { entries, phrases, stats } = buildCompact(recs);
  assert.deepEqual(Object.keys(entries).sort(), ["enter", "run"]);
  assert.deepEqual(entries.enter, { m: ["a", "b", "c"], p: ["verb", "noun"], l: "A1" });
  assert.equal(entries.run.m.length, MAX_MEANINGS);
  assert.deepEqual(Object.keys(phrases).sort(), ["a bit", "look after"]);          // wyrażenia trafiają do osobnej listy
  assert.deepEqual(phrases["look after"].m, ["opiekować się"]);
  assert.equal(stats.phrases, 2);
  assert.equal(stats.droppedMultiword, 1);                                      // 5 wyrazów — za długie
  assert.equal(stats.droppedNoMeaning, 1); assert.equal(stats.droppedInvalid, 2); assert.equal(stats.merged, 1);
});
test("recordsFromJson: tablica i obiekt", () => {
  assert.equal(recordsFromJson([1, 2]).length, 2);
  assert.equal(recordsFromJson({ a: 1, b: 2 }).length, 2);
  assert.equal(recordsFromJson("x").length, 0);
});
test("CLI build-dictionary: tworzy krumeto.json i kopiuje licencje", async () => {
  const out = await mkdtemp(path.join(tmpdir(), "dict-"));
  const r = spawnSync(process.execPath, ["scripts/build-dictionary.mjs", "--src", FIX, "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(await readFile(path.join(out, "krumeto.json"), "utf8"));
  assert.equal(data.direction, "en-pl");
  assert.equal(data.count, Object.keys(data.entries).length);
  assert.equal(data.meta.license, "CC BY-SA 4.0");
  assert.deepEqual(data.entries.enter.m, ["wchodzić", "wpisywać", "wejść"]);
  assert.equal(data.entries.apple.m[0], "jabłko");           // klucze znormalizowane
  assert.equal(data.entries["café"].m[0], "kawiarnia");
  assert.equal(data.entries["a bit"], undefined);                                // frazy nie są w entries…
  assert.deepEqual(data.phrases["a bit"].m, ["trochę"]);                          // …tylko w phrases
  assert.deepEqual(data.phrases["look after"].m, ["opiekować się", "doglądać"]);
  assert.equal(data.phraseCount, Object.keys(data.phrases).length);
  assert.ok((await readdir(out)).includes("krumeto-LICENSE.txt"), "licencja źródła ma być skopiowana");
});
test("CLI build-dictionary: czytelny błąd przy braku danych", async () => {
  const empty = await mkdtemp(path.join(tmpdir(), "empty-"));
  const r = spawnSync(process.execPath, ["scripts/build-dictionary.mjs", "--src", empty, "--out", empty], { encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Brak danych/);
});

test("buildCompact: adres Wiktionary zapisywany tylko, gdy różni się od standardowego i jest bezpieczny", () => {
  const { entries, phrases, stats } = buildCompact([
    { word: "book", meaning: ["książka"], url: "https://en.wiktionary.org/wiki/book#English" },        // standardowy → nie zapisujemy
    { word: "apple", meaning: ["jabłko"], url: "https://en.wiktionary.org/wiki/Apple" },             // inna wielkość liter → zapisujemy
    { word: "bad", meaning: ["zły"], url: "https://evil.example/wiki/bad" },                         // obcy host → odrzucony
    { word: "look after", meaning: ["opiekować się"], url: "https://en.wiktionary.org/wiki/look_after" }
  ]);
  assert.equal(entries.book.u, undefined); assert.equal(entries.apple.u, "https://en.wiktionary.org/wiki/Apple");
  assert.equal(entries.bad.u, undefined); assert.equal(phrases["look after"].u, undefined);
  assert.equal(stats.customUrls, 1); assert.equal(stats.rejectedUrls, 1);
});

test("dokumenty licencyjne: nazwy z serwera Krumeto (third-party-notices.txt) są rozpoznawane i kopiowane pod nazwą kanoniczną", async () => {
  const { mkdtemp, writeFile, readdir } = await import("node:fs/promises");
  const src = await mkdtemp(path.join(tmpdir(), "n-src-")), out = await mkdtemp(path.join(tmpdir(), "n-out-"));
  await writeFile(path.join(src, "krumeto.json"), JSON.stringify([{ word: "go", meaning: ["iść"] }]));
  await writeFile(path.join(src, "third-party-notices.txt"), "NOTICES"); await writeFile(path.join(src, "license-data.md"), "LICENSE DATA");
  const r = spawnSync(process.execPath, ["scripts/build-dictionary.mjs", "--src", src, "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const files = await readdir(out);
  assert.ok(files.includes("krumeto-THIRD_PARTY_NOTICES.txt") && files.includes("krumeto-LICENSE-DATA.md"), files.join(","));
  assert.equal(await readFile(path.join(out, "krumeto-THIRD_PARTY_NOTICES.txt"), "utf8"), "NOTICES");
});
