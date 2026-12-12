import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { formCode, parseTags, buildForms, buildFormsAsync } from "../../scripts/lib/forms.mjs";
import { createDictionary, FORM_LABELS, FORM_NEEDS, FALSE_FORMS } from "../../src/dictionary.js";

const T = (...t) => JSON.stringify(t);

test("formCode: kody z tagów Wiktionary", () => {
  assert.equal(formCode(["plural"]), "pl"); assert.equal(formCode(["past"]), "past");
  assert.equal(formCode(["participle", "past"]), "pp"); assert.equal(formCode(["participle", "present"]), "ing");
  assert.equal(formCode(["present", "singular", "third-person"]), "3sg");
  assert.equal(formCode(["comparative"]), "comp"); assert.equal(formCode(["superlative"]), "sup");
  assert.equal(formCode(["alternative"]), "alt"); assert.equal(formCode(["alternative", "obsolete"]), "arch");
  assert.equal(formCode([]), ""); assert.equal(formCode(["cokolwiek"]), "");
  for (const code of ["pl", "past", "pp", "ing", "3sg", "comp", "sup", "part", "arch", "alt"]) assert.ok(FORM_LABELS[code], code);
});
test("parseTags: JSON, tablica, śmieci", () => {
  assert.deepEqual(parseTags('["a","b"]'), ["a", "b"]); assert.deepEqual(parseTags(["x", 1]), ["x"]);
  for (const bad of [null, "", "{nie json", '{"a":1}', 5]) assert.deepEqual(parseTags(bad), []);
});
test("buildForms: filtruje cudze hasła, identyczne formy, wielowyrazowe i błędy pisowni; scala wiele haseł", async () => {
  const rows = [
    { form: "things", lemma: "thing", tags: T("plural") }, { form: "went", lemma: "go", tags: T("past") }, { form: "gone", lemma: "go", tags: T("participle", "past") },
    { form: "leaves", lemma: "leaf", tags: T("plural") }, { form: "leaves", lemma: "leave", tags: T("present", "singular", "third-person") },
    { form: "dixnary", lemma: "dictionary", tags: T("alternative", "obsolete", "pronunciation-spelling") },
    { form: "x", lemma: "zzz", tags: T("plural") }, { form: "thing", lemma: "thing", tags: null }, { form: "a b", lemma: "thing", tags: null },
    { form: "Saw", lemma: "see", tags: T("past") }, { form: "saw", lemma: "see", tags: null }, { form: "weird", lemma: "go", tags: T("dziwny") }
  ];
  const keep = new Set(["thing", "go", "leaf", "leave", "dictionary", "see"]);
  const { forms, stats } = buildForms(rows, keep);
  assert.equal(forms.things, "thing|pl"); assert.equal(forms.went, "go|past"); assert.equal(forms.gone, "go|pp");
  assert.deepEqual(forms.leaves, ["leaf|pl", "leave|3sg"]);
  assert.equal(forms.dixnary, undefined); assert.equal(forms.x, undefined); assert.equal(forms.thing, undefined);
  assert.equal(forms.saw, "see|past", "wpis z kodem wypiera wpis bez kodu dla tego samego hasła");
  assert.equal(forms.weird, "go|"); assert.equal(stats.unknownTags.get("dziwny"), 1);
  assert.equal(stats.excluded, 1); assert.equal(stats.skippedLemma, 1); assert.equal(stats.multiword, 1);
  const a = await buildFormsAsync((async function* () { for (const r of rows) yield r; })(), keep);
  assert.deepEqual(a.forms, forms);
});

// --- import z bazy o układzie tabel jak u użytkownika (entries/senses/translations/forms/form_lead) ---
let DatabaseSync; try { ({ DatabaseSync } = await import("node:sqlite")); } catch { /* pomiń */ }
const SCHEMA = `
CREATE TABLE entries(id INTEGER PRIMARY KEY, lemma TEXT, pos TEXT, cefr TEXT, wiki_url TEXT);
CREATE TABLE senses(id INTEGER PRIMARY KEY, entry_id INT, ord INT, gloss TEXT);
CREATE TABLE translations(id INTEGER PRIMARY KEY, entry_id INT, sense_id INT, lang TEXT, text TEXT);
CREATE TABLE forms(entry_id INT, form TEXT, tags TEXT);
CREATE TABLE form_lead(entry_id INT, base TEXT, base_pos TEXT, tags TEXT);
INSERT INTO entries VALUES (1,'thing','noun','A1',NULL),(2,'go','verb','A1',NULL),(3,'accommodating','adj',NULL,NULL),(4,'look','verb','A1',NULL),(5,'accommodate','verb','B2',NULL),(6,'look after','verb',NULL,NULL);
INSERT INTO senses VALUES (1,1,0,'x'),(2,2,0,'y'),(3,3,0,'z'),(4,4,0,'w'),(5,5,0,'v'),(6,6,0,'u');
INSERT INTO translations(entry_id,sense_id,lang,text) VALUES (1,1,'pl','rzecz'),(2,2,'pl','iść'),(3,3,'pl','uprzejmy'),(4,4,'pl','patrzeć'),(5,5,'pl','pomieścić'),(6,6,'pl','opiekować się');
INSERT INTO forms VALUES (1,'things','["plural"]'),(2,'went','["past"]'),(2,'gone','["participle","past"]'),(4,'looked','["past"]'),(4,'looking','["participle","present"]'),(2,'gooo','["misspelling"]');
INSERT INTO form_lead VALUES (3,'accommodate','verb','["participle","present"]');`;

test("import: automap wykrywa tabele forms i form_lead, build zapisuje formy tylko dla haseł ze słownika", async (t) => {
  if (!DatabaseSync) return t.skip();
  const dir = await mkdtemp(path.join(tmpdir(), "forms-")), out = await mkdtemp(path.join(tmpdir(), "forms-out-"));
  const db = new DatabaseSync(path.join(dir, "k.sqlite")); db.exec(SCHEMA); db.close();
  const { openSqlite } = await import("../../scripts/lib/sqlite.mjs"); const { detectMapping } = await import("../../scripts/lib/automap.mjs");
  const dbr = await openSqlite(path.join(dir, "k.sqlite")); const m = detectMapping(dbr); dbr.close();
  assert.ok(!m.error, m.error); assert.match(m.formsQuery, /form_lead/); assert.equal(m.notes.formsTable, "forms");
  await writeFile(path.join(dir, "mapping.json"), JSON.stringify({ file: path.join(dir, "k.sqlite"), query: m.query, formsQuery: m.formsQuery }));
  const r = spawnSync(process.execPath, ["--no-warnings", "scripts/build-dictionary.mjs", "--src", dir, "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr + r.stdout); assert.match(r.stdout, /Formy odmienione: zapisano/);
  const data = JSON.parse(await readFile(path.join(out, "krumeto.json"), "utf8"));
  assert.equal(data.forms.things, "thing|pl"); assert.equal(data.forms.went, "go|past"); assert.equal(data.forms.gone, "go|pp");
  assert.equal(data.forms.looked, "look|past", "„look” jest pierwszym słowem wyrażenia „look after”");
  assert.equal(data.forms.accommodating, "accommodate|ing", "hasło będące zarazem formą (form_lead)");
  assert.equal(data.forms.gooo, undefined, "błąd pisowni wykluczony");
  assert.equal(data.formCount, Object.keys(data.forms).length);
});

// --- słownik z prawdziwymi formami ---
const DICT = { format: "x", entries: { thing: { m: ["rzecz", "coś"], p: ["noun"] }, go: { m: ["iść"], p: ["verb"] }, stop: { m: ["zatrzymać"], p: ["verb"] }, quick: { m: ["szybki"], p: ["adj"] }, see: { m: ["widzieć"], p: ["verb"] }, saw: { m: ["piła"], p: ["noun"] }, look: { m: ["patrzeć"], p: ["verb"] }, news: { m: ["wiadomości"], p: ["noun"] }, new: { m: ["nowy"], p: ["adj"] }, suitable: { m: ["odpowiedni"], p: ["adj"] } },
  phrases: { "look after": { m: ["opiekować się"] } },
  forms: { things: "thing|pl", went: "go|past", gone: "go|pp", saw: "see|past", looked: "look|past", looks: ["look|3sg"], "looking": "look|ing" } };
const mk = async (data = DICT, own = { entries: [] }) => { const d = createDictionary({ baseUrl: "http://x/", fetchFn: async (u) => new Response(u.endsWith("krumeto.json") ? JSON.stringify(data) : JSON.stringify(own)) }); await d.load(); return d; };

test("słownik z formami: things→thing (liczba mnoga), went→go, gone→go; stan zawiera liczbę form", async () => {
  const d = await mk();
  assert.equal(d.state.krumeto.forms, 7);
  const h = d.lookup("things").hits[0];
  assert.deepEqual([h.matchedWord, h.via, h.formCode], ["thing", "lemma", "pl"]);
  assert.equal(d.lookup("went").hits[0].matchedWord, "go"); assert.equal(d.lookup("gone").hits[0].formCode, "pp");
});
test("z prawdziwymi formami reguły odmiany są wyłączone: brak wpisu w danych = brak dopasowania (stopped ↛ stop)", async () => {
  const d = await mk();
  assert.deepEqual(d.lookup("stopped").hits, []);
  assert.deepEqual(d.lookup("quicker").hits, []);
});
test("słowotwórstwo (-ly) zostaje jako rezerwa także z formami: suitably → suitable", async () => {
  const d = await mk();
  assert.deepEqual(d.lookup("suitably").hits.map((x) => x.matchedWord), ["suitable"]);
});
test("słowo wprost i forma innego hasła: oba odczyty (saw → piła + see)", async () => {
  const d = await mk();
  assert.deepEqual(d.lookup("saw").hits.map((x) => `${x.matchedWord}:${x.via}`), ["saw:exact", "see:lemma"]);
});
test("„news” nie jest formą od „new” (dane, nie reguły)", async () => {
  assert.deepEqual((await mk()).lookup("news").hits.map((x) => x.matchedWord), ["news"]);
});
test("wyrażenia: forma czasownika z danych (looked after, looks after, looking after)", async () => {
  const d = await mk();
  for (const w of ["looked", "looks", "looking"]) {
    const text = `She ${w} after the child.`;
    assert.deepEqual(d.lookupPhrasesAt(text, text.indexOf(w)).map((h) => h.matchedWord), ["look after"], w);
  }
  assert.deepEqual(d.lookupPhraseText("Looked after").map((h) => h.matchedWord), ["look after"]);
});
test("bez form w danych (stary słownik) działają reguły, jak dotąd", async () => {
  const old = structuredClone(DICT); delete old.forms;
  const d = await mk(old);
  assert.equal(d.state.krumeto.forms, 0);
  assert.equal(d.lookup("stopped").hits[0]?.matchedWord, "stop");
});

// --- zgodność formy z częścią mowy hasła (dane Wiktionary bywają szersze niż sens, np. „news” jako liczba mnoga od „new”) ---
const withForms = (forms, extra = {}) => ({ ...DICT, entries: { ...DICT.entries, ...extra }, forms: { ...DICT.forms, ...forms } });
test("forma z danych niezgodna z częścią mowy hasła jest pomijana: liczba mnoga przymiotnika (news→new) nie dokłada odczytu", async () => {
  const d = await mk(withForms({ news: "new|pl" }));
  assert.deepEqual(d.lookup("news").hits.map((h) => h.matchedWord), ["news"], "zostaje tylko „news” — wiadomości");
});
test("kontrola części mowy dotyczy każdego rodzaju formy; zgodne formy działają, hasło bez znanej części mowy nie jest blokowane", async () => {
  const d = await mk(withForms({ quickers: "quick|pl", thinged: "thing|past", seen: "see|pp", quickest: "quick|sup", quicker: "quick|comp", stopless: "stop|pl", mystery: "mystery|pl" }, { mystery: { m: ["tajemnica"], p: [] } }));
  assert.deepEqual(d.lookup("quickers").hits, [], "liczba mnoga przymiotnika");
  assert.deepEqual(d.lookup("thinged").hits, [], "czas przeszły rzeczownika");
  assert.deepEqual(d.lookup("stopless").hits, [], "liczba mnoga czasownika");
  assert.equal(d.lookup("seen").hits[0].matchedWord, "see"); assert.equal(d.lookup("quickest").hits[0].formCode, "sup"); assert.equal(d.lookup("quicker").hits[0].matchedWord, "quick");
  assert.equal(d.lookup("mystery").hits[0].matchedWord, "mystery", "brak danych o części mowy hasła — forma nie jest odrzucana");
});
test("lista znanych błędnych form jest stosowana nawet, gdy hasło ma pasującą część mowy (news>new)", async () => {
  assert.ok(FALSE_FORMS.has("news>new"));
  const d = await mk(withForms({ news: "new|pl" }, { new: { m: ["nowy", "nowina"], p: ["adj", "noun"] } }));
  assert.deepEqual(d.lookup("news").hits.map((h) => h.matchedWord), ["news"]);
  assert.deepEqual(FORM_NEEDS.pl, ["noun"]); assert.deepEqual(FORM_NEEDS["3sg"], ["verb"]); assert.ok(!("alt" in FORM_NEEDS) && !("arch" in FORM_NEEDS), "warianty zapisu i formy archaiczne nie wymagają konkretnej części mowy");
});
