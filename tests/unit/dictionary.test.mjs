import test, { before } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDictionary } from "../../src/dictionary.js";

const BASE = "http://test.local/dictionary/";
let files = {};
before(async () => {
  const out = await mkdtemp(path.join(tmpdir(), "dict-"));
  const r = spawnSync(process.execPath, ["scripts/build-dictionary.mjs", "--src", "tests/fixtures/krumeto-sample", "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  files = {
    "krumeto.json": await readFile(path.join(out, "krumeto.json"), "utf8"),
    "own.json": await readFile("tests/fixtures/own-base.json", "utf8")        // zamrożona kopia: żywy public/dictionary/own.json rośnie wraz z uzupełnieniami użytkownika
  };
});
const fakeFetch = (table, calls = []) => async (url) => {
  calls.push(url);
  const name = url.replace(BASE, "");
  if (!(name in table)) return new Response("nope", { status: 404 });
  return new Response(table[name], { status: 200 });
};

test("ładuje obie bazy; słowo z bazy własnej → tylko baza własna (z przykładami)", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.equal(d.state.krumeto.status, "ready"); assert.ok(d.state.krumeto.count >= 10);
  assert.equal(d.state.own.status, "ready"); assert.ok(d.state.own.count >= 40);
  const r = d.lookup("Enter,");
  assert.equal(r.hits.length, 1);                                   // kolejność: własna, a jeśli jest — Krumeto już nie
  assert.equal(r.hits[0].source, "own"); assert.equal(r.hits[0].via, "exact");
  assert.ok(r.hits[0].examples.length > 0);
});
test("słowo spoza bazy własnej → Krumeto, ze WSZYSTKIMI znaczeniami", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  const r = d.lookup("about");
  assert.equal(r.hits.length, 1); assert.equal(r.hits[0].source, "krumeto");
  assert.deepEqual(r.hits[0].translations, ["o", "około", "dotyczący"]);
  assert.equal(d.lookup("stop").hits[0].source, "krumeto");
});
test("formy odmienione: things→thing, went→go, remembered→remember, children→child (z oznaczeniem formy podstawowej)", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  const k = (w) => d.lookup(w).hits.map((h) => `${h.source}:${h.matchedWord}:${h.via}`);
  assert.deepEqual(k("things"), ["krumeto:thing:lemma"]);
  assert.deepEqual(k("went"), ["krumeto:go:lemma"]);                 // pełne znaczenia z Krumeto, nie przykład z bazy własnej
  assert.deepEqual(k("remembered"), ["krumeto:remember:lemma"]);
  assert.deepEqual(k("children"), ["krumeto:child:lemma"]);
  assert.deepEqual(k("entered"), ["krumeto:enter:lemma"]);
  assert.deepEqual(k("enter"), ["own:enter:exact"]);                 // to samo słowo w bazie własnej → ona wygrywa
});
test("bez Krumeto formy odmienione szukane są w bazie własnej (rezerwa)", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch({ "own.json": files["own.json"] }) });
  await d.load();
  assert.deepEqual(d.lookup("entered").hits.map((h) => `${h.source}:${h.matchedWord}:${h.via}`), ["own:enter:lemma"]);
});
test("część mowy odsiewa fałszywe dopasowania: „news” nie jest formą od „new”", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.deepEqual(d.lookup("news").hits.map((h) => h.matchedWord), ["news"]);
});
test("słowo wprost + forma odmieniona: pokazane oba odczyty (saw → piła + see; found → założyć + find)", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.deepEqual(d.lookup("saw").hits.map((h) => h.matchedWord), ["saw", "see"]);   // „see” jest w Krumeto
  assert.deepEqual(d.lookup("found").hits.map((h) => h.matchedWord), ["found", "find"]);
});
test("przysłówek istniejący wprost nie dostaje dodatkowego odczytu (quickly), brakujący jest wiązany z przymiotnikiem", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.deepEqual(d.lookup("quickly").hits.map((h) => h.matchedWord), ["quickly"]);
  assert.deepEqual(d.lookup("suitably").hits.map((h) => h.matchedWord), ["suitable"]);
});
test("useInflections: false → tylko słowo wprost", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files), useInflections: false });
  await d.load();
  for (const w of ["things", "went", "entered"]) assert.deepEqual(d.lookup(w).hits, [], w);
});
test("brak hasła → pusta lista, nie wyjątek", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.deepEqual(d.lookup("zzzzqqq").hits, []);
  assert.deepEqual(d.lookup("1984").hits, []);
});
test("metadane źródła i licencji z SOURCE.json trafiają do stanu słownika", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.equal(d.state.krumeto.meta.license, "CC BY-SA 4.0");
  assert.match(d.state.krumeto.meta.modifications, /EN→PL/);
});
test("brak krumeto.json (404) → status missing, baza własna działa", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch({ "own.json": files["own.json"] }) });
  await d.load();
  assert.equal(d.state.krumeto.status, "missing");
  assert.equal(d.lookup("book").hits[0].source, "own"); assert.deepEqual(d.lookup("stop").hits, []);
});
test("Vite/SPA zwraca index.html z kodem 200 → traktowane jako brak pliku (błąd z v0.1)", async () => {
  const html = "<!doctype html><html></html>";
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch({ "krumeto.json": html, "own.json": html }) });
  await d.load();
  assert.equal(d.state.krumeto.status, "missing"); assert.equal(d.state.own.status, "missing");
});
test("uszkodzony JSON i zły format → status error z komunikatem", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch({ "krumeto.json": "{broken", "own.json": '{"entries":5}' }) });
  await d.load();
  assert.equal(d.state.krumeto.status, "error"); assert.match(d.state.krumeto.error, /uszkodzony/);
  assert.equal(d.state.own.status, "error");
});
test("błąd sieci nie rzuca wyjątku", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: async () => { throw new TypeError("offline"); } });
  await d.load();
  assert.equal(d.state.krumeto.status, "error");
});
test("wyszukiwanie lokalne: żadne zapytanie nie wychodzi poza baseUrl i lookup() nie używa sieci", async () => {
  const calls = [];
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files, calls) });
  await d.load();
  const before = calls.length;
  for (const w of ["book", "entered", "stop", "xyz", "went", "things"]) d.lookup(w);
  assert.equal(calls.length, before);
  assert.ok(calls.every((u) => u.startsWith(BASE)));
});
test("własna baza: każdy wpis ma tłumaczenie i poprawne przykłady", () => {
  const data = JSON.parse(files["own.json"]);
  const seen = new Set();
  for (const e of data.entries) {
    assert.ok(e.word && e.translations.length, e.word);
    assert.ok(!seen.has(e.word), `duplikat: ${e.word}`); seen.add(e.word);
    for (const x of e.examples ?? []) assert.ok(x.en && x.pl, e.word);
  }
});

test("wyrażenia: Krumeto + baza własna (własna ma pierwszeństwo), z kontekstu akapitu", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.ok(d.state.krumeto.phrases >= 4); assert.ok(d.state.own.phrases >= 4);
  const text = "She looked after the child and gave up. Then she found out.";
  const hit = (w) => d.lookupPhrasesAt(text, text.indexOf(w)).map((h) => `${h.source}:${h.matchedWord}[${h.surface}]`);
  assert.deepEqual(hit("looked"), ["krumeto:look after[looked after]"]);
  assert.deepEqual(hit("gave"), ["own:give up[gave up]"]);            // wyrażenie z bazy własnej
  assert.deepEqual(hit("found"), ["krumeto:find out[found out]"]);
  assert.deepEqual(hit("child"), []);
  assert.deepEqual(d.lookupPhrasesAt("Please look it up.", 7).map((h) => h.matchedWord), ["look up"]);
});
test("wyrażenie zaznaczone ręcznie: forma odmieniona pierwszego słowa", async () => {
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch(files) });
  await d.load();
  assert.deepEqual(d.lookupPhraseText("Looked  after").map((h) => h.matchedWord), ["look after"]);
  assert.deepEqual(d.lookupPhraseText("takes care of").map((h) => `${h.source}:${h.matchedWord}`), ["own:take care of"]);
  assert.deepEqual(d.lookupPhraseText("no such phrase"), []);
  assert.deepEqual(d.lookupPhraseText("single"), []);
});
test("bez pliku z wyrażeniami (stary krumeto.json bez „phrases”) słownik działa", async () => {
  const old = JSON.parse(files["krumeto.json"]); delete old.phrases;
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch({ ...files, "krumeto.json": JSON.stringify(old) }) });
  await d.load();
  assert.equal(d.state.krumeto.status, "ready"); assert.deepEqual(d.lookupPhrasesAt("She looked after him.", 5), []);
  assert.ok(d.lookup("things").hits.length);
});

test("link do Wiktionary: tylko dla Krumeto (adres standardowy albo bezpieczny adres z danych); baza własna bez linku", async () => {
  const k = JSON.parse(files["krumeto.json"]);
  k.entries.stop.u = "https://en.wiktionary.org/wiki/Stop";                // adres odmienny — z danych
  k.entries.about.u = "https://evil.example/phish";                        // niebezpieczny — ignorowany
  const d = createDictionary({ baseUrl: BASE, fetchFn: fakeFetch({ ...files, "krumeto.json": JSON.stringify(k) }) });
  await d.load();
  assert.equal(d.lookup("stop").hits[0].wiki, "https://en.wiktionary.org/wiki/Stop");
  assert.equal(d.lookup("about").hits[0].wiki, "https://en.wiktionary.org/wiki/about#English");
  assert.equal(d.lookup("things").hits[0].wiki, "https://en.wiktionary.org/wiki/thing#English");   // forma podstawowa → hasło podstawowe
  assert.equal(d.lookup("enter").hits[0].wiki, null);                                              // baza własna
  const text = "She looked after the child.";
  assert.equal(d.lookupPhrasesAt(text, 5)[0].wiki, "https://en.wiktionary.org/wiki/look_after#English");
});

test("żywa baza własna (public/dictionary/own.json): poprawny format także po dopisaniu uzupełnień (przykłady opcjonalne, wpisy automatyczne, formy)", async () => {
  const data = JSON.parse(await readFile("public/dictionary/own.json", "utf8"));
  assert.ok(Array.isArray(data.entries) && data.entries.length >= 51, "baza ma co najmniej wpisy początkowe");
  const seen = new Set();
  for (const e of data.entries) {
    assert.ok(typeof e.word === "string" && e.word.trim(), "wpis bez słowa");
    assert.ok(Array.isArray(e.translations) && e.translations.length && e.translations.every((t) => typeof t === "string" && t.trim()), `tłumaczenia: ${e.word}`);
    assert.ok(!seen.has(e.word), `duplikat: ${e.word}`); seen.add(e.word);
    for (const x of e.examples ?? []) assert.ok(x.en && x.pl, `przykład: ${e.word}`);
    if ("auto" in e) assert.equal(typeof e.auto, "boolean", `auto: ${e.word}`);
    for (const f of e.forms ?? []) assert.ok(typeof (typeof f === "string" ? f : f?.form) === "string", `forma: ${e.word}`);
  }
});
