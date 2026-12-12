import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, mkdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { normalizeBatchEntry, mergeBatch } from "../../scripts/lib/merge-own.mjs";
import { createDictionary, AUTO_LABEL } from "../../src/dictionary.js";
import { testDictionaryFiles } from "../helpers/book-fixture.mjs";

const run = (args, cwd) => new Promise((resolve) => execFile(process.execPath, args, { encoding: "utf8", timeout: 30000, cwd }, (err, stdout, stderr) => resolve({ status: err ? (err.code ?? 1) : 0, stdout, stderr })));

test("normalizeBatchEntry: czyści słowo, tłumaczenia, części mowy i formy; błędne odrzuca", () => {
  const e = normalizeBatchEntry({ word: "  Scribble ", translations: [" bazgrać ", "gryzmolić", "bazgrać", 5, ""], pos: ["verb", "kosmos"], forms: ["Scribbled", { form: "scribbling", code: "ing" }, { form: "scribbles", code: "zły-kod" }, "scribble", "a b"] });
  assert.deepEqual(e, { word: "scribble", translations: ["bazgrać", "gryzmolić"], pos: ["verb"], forms: [{ form: "scribbled", code: "" }, { form: "scribbling", code: "ing" }, { form: "scribbles", code: "" }], auto: true });
  assert.deepEqual(normalizeBatchEntry({ word: "look after", translations: "opiekować się" }).forms, [], "wyrażenia nie mają form");
  assert.equal(normalizeBatchEntry({ word: "x", translations: ["y"], auto: false }).auto, false);
  for (const bad of [null, {}, { word: 5 }, { word: "1984", translations: ["x"] }, { word: "ok", translations: [] }, { word: "ok", translations: ["x".repeat(81)] }]) assert.ok(normalizeBatchEntry(bad).error, JSON.stringify(bad));
});

const manual = [{ word: "quiet", translations: ["cichy"], pos: ["adj"] }, { word: "book", translations: ["książka"] }];
const knows = (set) => (w) => set.has(w);
test("mergeBatch: dodaje nowe, nie rusza wpisów ręcznych, pomija to, co zna Krumeto, aktualizuje automatyczne, wpisy ręczne zostają na początku", () => {
  const existing = [...manual, { word: "zeta", translations: ["stare"], auto: true }];
  const batch = [
    { word: "gloomy", translations: ["ponury"], pos: ["adj"] }, { word: "quiet", translations: ["spokojny"] }, { word: "house", translations: ["dom"] },
    { word: "zeta", translations: ["nowe"] }, { word: "gloomy", translations: ["inne"] }, { word: "", translations: ["x"] }, { word: "alpha", translations: ["alfa"] }
  ];
  const { entries, report } = mergeBatch(existing, batch, knows(new Set(["house"])));
  assert.deepEqual(report.added, ["gloomy", "alpha"]); assert.deepEqual(report.updated, ["zeta"]);
  assert.deepEqual(report.skipped.map((s) => `${s.word}: ${s.reason}`), ["quiet: istnieje wpis ręczny w bazie własnej", "house: Krumeto już zna to słowo", "gloomy: powtórzone w paczce"]);
  assert.equal(report.invalid.length, 1);
  assert.deepEqual(entries.map((e) => e.word), ["quiet", "book", "alpha", "gloomy", "zeta"], "ręczne najpierw (kolejność zachowana), automatyczne alfabetycznie");
  assert.equal(entries.find((e) => e.word === "quiet").translations[0], "cichy");
  assert.equal(entries.find((e) => e.word === "zeta").translations[0], "nowe");
  assert.ok(entries.filter((e) => e.auto).length === 3 && !entries.find((e) => e.word === "book").auto);
});
test("mergeBatch: formy, które Krumeto już zna, są odrzucane (nie zasłaniamy Krumeto); powtórne scalenie nic nie zmienia", () => {
  const batch = [{ word: "scribble", translations: ["bazgrać"], forms: ["scribbled", { form: "saw", code: "past" }] }];
  const first = mergeBatch([], batch, knows(new Set(["saw"])));
  assert.deepEqual(first.entries[0].forms, [{ form: "scribbled", code: "" }]);
  assert.match(first.report.formsDropped[0], /saw.*scribble/);
  const second = mergeBatch(first.entries, batch, knows(new Set(["saw"])));
  assert.deepEqual(second.report.unchanged, ["scribble"]); assert.equal(second.report.added.length + second.report.updated.length, 0);
});

async function setup(own = { format: "x", name: "Baza własna", entries: manual }) {
  const dir = await mkdtemp(path.join(tmpdir(), "mo-")), dict = path.join(dir, "dict"); await mkdir(dict);
  const files = testDictionaryFiles(); files["own.json"] = JSON.stringify(own);
  for (const [f, c] of Object.entries(files)) await writeFile(path.join(dict, f), c);
  return { dir, dict, ownPath: path.join(dict, "own.json") };
}
test("merge-own (CLI): zapisuje own.json, zachowuje metadane, robi kopię poprzedniej wersji; --dry-run nic nie zmienia", async () => {
  const { dir, dict, ownPath } = await setup();
  const batchFile = path.join(dir, "p.json");
  await writeFile(batchFile, JSON.stringify({ entries: [{ word: "gloomy", translations: ["ponury"], pos: ["adj"], forms: ["gloomier"] }, { word: "house", translations: ["x"] }, { word: "walked", translations: ["x"] }] }));
  const before = await readFile(ownPath, "utf8");
  const dry = await run([path.resolve("scripts/merge-own.mjs"), batchFile, "--own", ownPath, "--dict", dict, "--dry-run"], dir);
  assert.equal(dry.status, 0, dry.stderr); assert.match(dry.stdout, /Dodane: 1 — gloomy/); assert.match(dry.stdout, /house: Krumeto już zna to słowo/); assert.match(dry.stdout, /walked: Krumeto już zna to słowo/);
  assert.equal(await readFile(ownPath, "utf8"), before, "dry-run nie zapisuje");
  const real = await run([path.resolve("scripts/merge-own.mjs"), batchFile, "--own", ownPath, "--dict", dict], dir);
  assert.equal(real.status, 0, real.stderr);
  const own = JSON.parse(await readFile(ownPath, "utf8"));
  assert.equal(own.name, "Baza własna"); assert.deepEqual(own.entries.map((e) => e.word), ["quiet", "book", "gloomy"]);
  assert.deepEqual(own.entries[2], { word: "gloomy", translations: ["ponury"], pos: ["adj"], forms: [{ form: "gloomier", code: "" }], auto: true });
  const backups = await readdir(path.join(dir, "data-source/backups")); assert.equal(backups.length, 1);
  assert.equal(await readFile(path.join(dir, "data-source/backups", backups[0]), "utf8"), before, "kopia = stan sprzed zapisu");
  const again = await run([path.resolve("scripts/merge-own.mjs"), batchFile, "--own", ownPath, "--dict", dict], dir);
  assert.match(again.stdout, /Nic do zapisania/);
});
test("merge-own (CLI): błędy — brak pliku, zły format, brak słownika Krumeto", async () => {
  const { dir, dict, ownPath } = await setup();
  const script = path.resolve("scripts/merge-own.mjs");
  assert.notEqual((await run([script, path.join(dir, "nie-ma.json"), "--own", ownPath, "--dict", dict], dir)).status, 0);
  await writeFile(path.join(dir, "zly.json"), '{"cos": 1}');
  const bad = await run([script, path.join(dir, "zly.json"), "--own", ownPath, "--dict", dict], dir); assert.notEqual(bad.status, 0); assert.match(bad.stderr, /entries/);
  await writeFile(path.join(dir, "ok.json"), "[]");
  const empty = await mkdtemp(path.join(tmpdir(), "mo-empty-"));
  const nok = await run([script, path.join(dir, "ok.json"), "--own", ownPath, "--dict", empty], dir); assert.notEqual(nok.status, 0); assert.match(nok.stderr, /Krumeto/);
});

// --- słownik: wpisy automatyczne w bazie własnej ---
const mk = async (own) => { const f = testDictionaryFiles(); const d = createDictionary({ baseUrl: "http://x/", fetchFn: async (u) => new Response(u.endsWith("krumeto.json") ? f["krumeto.json"] : JSON.stringify(own)) }); await d.load(); return d; };
const OWN = { entries: [
  { word: "gloomy", translations: ["ponury"], pos: ["adj"], auto: true, forms: [{ form: "gloomier", code: "comp" }, "gloomiest"] },
  { word: "scribble", translations: ["bazgrać"], pos: ["verb"], auto: true, forms: [{ form: "scribbled", code: "past" }] },
  { word: "quiet", translations: ["cichy"] }
] };
test("słownik: wpis automatyczny ma osobną etykietę, ręczny zwykłą; liczniki w stanie", async () => {
  const d = await mk(OWN);
  assert.equal(d.state.own.auto, 2); assert.equal(d.state.own.forms, 3);
  assert.equal(d.lookup("gloomy").hits[0].label, AUTO_LABEL); assert.equal(d.lookup("quiet").hits[0].label, "Baza własna");
  assert.ok(/automatyczne/.test(AUTO_LABEL));
});
test("słownik: odmieniona forma wpisu własnego wskazuje wpis (z podpisem typu formy); formy Krumeto działają jak dotąd", async () => {
  const d = await mk(OWN);
  const h = d.lookup("scribbled").hits[0];
  assert.deepEqual([h.source, h.matchedWord, h.via, h.formCode, h.label], ["own", "scribble", "lemma", "past", AUTO_LABEL]);
  assert.equal(d.lookup("gloomiest").hits[0].matchedWord, "gloomy"); assert.equal(d.lookup("GLOOMIER,").hits[0].formCode, "comp");
  assert.equal(d.lookup("walked").hits[0].source, "krumeto", "formy Krumeto działają jak dotąd");
  assert.deepEqual(d.lookup("scribbles").hits, [], "forma, której nie podano, nie jest zgadywana (reguły wyłączone, gdy słownik ma formy)");
});
test("słownik: wpis ręczny wygrywa z automatycznym o tym samym haśle; wpisy własne nie trafiają do puli Rozgrzewki", async () => {
  const d = await mk({ entries: [{ word: "gloomy", translations: ["ponury"], auto: true }, { word: "gloomy", translations: ["posępny"] }] });
  const h = d.lookup("gloomy").hits[0]; assert.equal(h.label, "Baza własna"); assert.deepEqual(h.translations.sort(), ["ponury", "posępny"]);
  assert.ok(!d.quizPool().pool.some((p) => p.lemma === "gloomy"), "uzupełnienia nie biorą udziału w pytaniach");
});
