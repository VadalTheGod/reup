import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_QUIZ, INTERVALS, normalizeQuizSettings, shouldAsk, makeRng, shuffle, cleanTranslation, bandOf, toPoolItem, buildPool, poolStats,
  normalizeHardWord, mergeHardWords, chooseHardWord, chooseDictionaryWord, buildOptions, buildQuestion, nextQuestion, gradeAnswer } from "../../src/quiz.js";
import { buildCompact } from "../../scripts/lib/build.mjs";

/** Mała sztuczna pula: 3 rzeczowniki (średnie), 3 czasowniki, przymiotniki; z częstością (z) albo samym CEFR. */
const E = (translations, pos, level = "", z = null) => ({ translations, pos, level, z });
const ENTRIES = new Map(Object.entries({
  house: E(["dom", "izba", "ród"], ["noun"], "A1", 55), car: E(["samochód", "auto"], ["noun"], "A1", 54), tree: E(["drzewo"], ["noun"], "A1", 50), table: E(["stół", "tabela"], ["noun"], "A1", 52),
  surge: E(["napływ", "przypływ"], ["noun"], "B2", 38), oath: E(["przysięga"], ["noun"], "B2", 36), scribble: E(["bazgrać", "gryzmolić"], ["verb", "noun"], "", 33),
  abandon: E(["porzucać", "porzucić"], ["verb"], "B1", 41), borrow: E(["pożyczać"], ["verb"], "B1", 44), arrive: E(["przybywać"], ["verb"], "A2", 49), argue: E(["kłócić się"], ["verb"], "B1", 45),
  arrogant: E(["arogancki"], ["adj"], "B2", 38), quiet: E(["cichy", "spokojny"], ["adj"], "A2", 47), heavy: E(["ciężki"], ["adj"], "A2", 46),
  london: E(["Londyn"], ["name"], "", 50), ouch: E(["au"], ["intj"], "", 30), weird: E(["dziwny (bardzo)"], ["adj"], "B1", 42), nolevel: E(["coś"], ["noun"], "", null)
}));
const pool = buildPool(ENTRIES), poolMap = new Map(pool.map((p) => [p.lemma, p]));

test("normalizeQuizSettings: domyślne, poprawne zachowane, nieprawidłowe odrzucone", () => {
  assert.deepEqual(normalizeQuizSettings(undefined), DEFAULT_QUIZ);
  assert.deepEqual(normalizeQuizSettings({ enabled: false, questions: 3, interval: "always", difficulty: "hard", lastPassedAt: 5 }), { enabled: false, questions: 3, interval: "always", difficulty: "hard", lastPassedAt: 5 });
  assert.deepEqual(normalizeQuizSettings({ enabled: "tak", questions: 9, interval: "co-chwile", difficulty: "x", lastPassedAt: -1 }), DEFAULT_QUIZ);
  assert.equal(DEFAULT_QUIZ.enabled, true); assert.equal(DEFAULT_QUIZ.questions, 1); assert.equal(DEFAULT_QUIZ.interval, "12h"); assert.equal(DEFAULT_QUIZ.difficulty, "medium");
});
test("shouldAsk: wyłączone, każde otwarcie, 12 h i 24 h", () => {
  const T = 1_000_000_000_000, H = 3600e3;
  assert.equal(shouldAsk({ enabled: false }, T), false);
  assert.equal(shouldAsk({ interval: "always", lastPassedAt: T }, T), true);
  assert.equal(shouldAsk({ interval: "12h", lastPassedAt: T - 11 * H }, T), false); assert.equal(shouldAsk({ interval: "12h", lastPassedAt: T - 12 * H }, T), true);
  assert.equal(shouldAsk({ interval: "24h", lastPassedAt: T - 23 * H }, T), false); assert.equal(shouldAsk({ interval: "24h", lastPassedAt: 0 }, T), true);
  assert.equal(INTERVALS["12h"].ms, 12 * H);
});
test("makeRng/shuffle: deterministyczne dla ziarna, permutacja bez utraty elementów", () => {
  const a = makeRng(7), b = makeRng(7); assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  const s = shuffle([1, 2, 3, 4, 5, 6], makeRng(3)); assert.deepEqual([...s].sort(), [1, 2, 3, 4, 5, 6]);
});
test("cleanTranslation: krótkie, bez nawiasów/cyfr/długich opisów", () => {
  assert.equal(cleanTranslation("  dom "), "dom"); assert.equal(cleanTranslation("tak zwany"), "tak zwany");
  for (const bad of ["dziwny (bardzo)", "a; b", "123", "x".repeat(31), "jeden dwa trzy cztery", "", null]) assert.equal(cleanTranslation(bad), null, String(bad));
});
test("bandOf: z częstości (zipf×10), a bez niej z CEFR; zbyt rzadkie i bez danych → null", () => {
  assert.equal(bandOf({ z: 55 }), "easy"); assert.equal(bandOf({ z: 44 }), "medium"); assert.equal(bandOf({ z: 33 }), "hard"); assert.equal(bandOf({ z: 20 }), null);
  assert.equal(bandOf({ z: null, level: "A2" }), "easy"); assert.equal(bandOf({ level: "B1" }), "medium"); assert.equal(bandOf({ level: "C2" }), "hard"); assert.equal(bandOf({}), null);
  assert.equal(bandOf({ z: 55, level: "C2" }), "easy", "częstość ma pierwszeństwo przed CEFR");
});
test("pula: odsiewa imiona własne, wykrzykniki i tłumaczenia „nieczyste”", () => {
  const lemmas = pool.map((p) => p.lemma);
  assert.ok(!lemmas.includes("london") && !lemmas.includes("ouch"));
  assert.ok(!lemmas.includes("weird"), "jedyne tłumaczenie ma nawias — nie nadaje się na opcję");
  assert.ok(lemmas.includes("house") && lemmas.includes("nolevel"));
  assert.equal(toPoolItem("Bad Word", E(["x"], ["noun"])), null); assert.equal(toPoolItem("a", E(["x"], ["noun"])), null);
  assert.deepEqual(poolStats(pool), { total: pool.length, easy: pool.filter((p) => p.band === "easy").length, medium: pool.filter((p) => p.band === "medium").length, hard: pool.filter((p) => p.band === "hard").length, withFrequency: pool.length - 1 });
});

test("normalizeHardWord: czyści pola, odrzuca niepoprawne", () => {
  const w = normalizeHardWord({ lemma: "  Look   After ", sentence: " She  looked after it. ", bookTitle: "B", surface: "looked", addedAt: 5, lastAskedAt: "x", lastCorrect: "tak" });
  assert.deepEqual(w, { lemma: "look after", addedAt: 5, sentence: "She looked after it.", bookTitle: "B", surface: "looked", lastAskedAt: 0, lastCorrect: null });
  for (const bad of [null, {}, { lemma: 5 }, { lemma: "" }, { lemma: "1984" }, { lemma: "<script>" }]) assert.equal(normalizeHardWord(bad), null, JSON.stringify(bad));
});
test("mergeHardWords: suma po haśle, wcześniejsza data dodania, nowszy wynik pytania", () => {
  const local = [{ lemma: "a", addedAt: 10, sentence: "", bookTitle: "", surface: "", lastAskedAt: 100, lastCorrect: true }];
  const incoming = [{ lemma: "a", addedAt: 5, sentence: "zdanie", lastAskedAt: 200, lastCorrect: false }, { lemma: "b", addedAt: 1 }, { lemma: "!!", addedAt: 1 }];
  const r = mergeHardWords(local, incoming);
  assert.equal(r.added, 1); assert.equal(r.updated, 1); assert.equal(r.words.length, 2);
  const a = r.words.find((w) => w.lemma === "a");
  assert.deepEqual([a.addedAt, a.sentence, a.lastAskedAt, a.lastCorrect], [5, "zdanie", 200, false]);
  assert.equal(mergeHardWords(r.words, incoming).updated, 0, "powtórne scalenie niczego nie zmienia");
});

test("chooseHardWord: tylko słowa z puli, bez wykluczonych; wyżej ważone źle odpowiedziane i dawno niepytane", () => {
  const now = 100 * 86400e3;
  const hw = [{ lemma: "house", lastAskedAt: now, lastCorrect: true }, { lemma: "quiet", lastAskedAt: 0, lastCorrect: false }, { lemma: "london", lastAskedAt: 0, lastCorrect: null }, { lemma: "phrase two", lastAskedAt: 0, lastCorrect: null }];
  const rng = makeRng(1); const counts = { house: 0, quiet: 0 };
  for (let i = 0; i < 600; i++) { const w = chooseHardWord(hw, poolMap, { now, rng }); assert.ok(w.lemma in counts, `nie z puli: ${w.lemma}`); counts[w.lemma]++; }
  assert.ok(counts.quiet > counts.house * 2, JSON.stringify(counts));
  assert.equal(chooseHardWord(hw, poolMap, { now, exclude: new Set(["house", "quiet"]), rng }), null);
  assert.equal(chooseHardWord([], poolMap, { rng }), null);
});
test("chooseDictionaryWord: wybrany przedział, potem rezerwa; wykluczone pomijane", () => {
  const rng = makeRng(2);
  for (let i = 0; i < 50; i++) assert.equal(chooseDictionaryWord(pool, "hard", { rng }).band, "hard");
  const onlyEasy = pool.filter((p) => p.band === "easy");
  assert.equal(chooseDictionaryWord(onlyEasy, "hard", { rng }).band, "easy", "brak słów w przedziale → dowolny przedział");
  const ex = new Set(pool.filter((p) => p.band === "hard").map((p) => p.lemma));
  for (let i = 0; i < 30; i++) assert.ok(!ex.has(chooseDictionaryWord(pool, "hard", { exclude: ex, rng }).lemma));
  assert.equal(chooseDictionaryWord([], "easy", { rng }), null);
});

test("buildOptions: 4 różne opcje, dokładnie jedna poprawna, zmyłki nie są żadnym tłumaczeniem hasła, ta sama część mowy", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rng = makeRng(seed), item = poolMap.get("house"), o = buildOptions(item, pool, rng);
    assert.equal(o.options.length, 4); assert.equal(o.options.filter((x) => x.correct).length, 1);
    assert.equal(new Set(o.options.map((x) => x.text.toLowerCase())).size, 4, "opcje się nie powtarzają");
    assert.equal(o.correctText, "dom");
    for (const x of o.options.filter((y) => !y.correct)) assert.ok(!item.all.has(x.text.toLowerCase()), `${x.text} jest tłumaczeniem „house”`);
    // ta sama główna część mowy (rzeczowniki) — pula ma ich dość
    const nouns = new Set(pool.filter((p) => p.pos[0] === "noun").map((p) => p.translations[0]));
    for (const x of o.options.filter((y) => !y.correct)) assert.ok(nouns.has(x.text), `${x.text} nie jest rzeczownikiem`);
  }
});
test("buildOptions: deterministyczne dla ziarna; za mała pula → null; rezerwa, gdy brak zmyłek tej samej części mowy", () => {
  assert.deepEqual(buildOptions(poolMap.get("car"), pool, makeRng(9)), buildOptions(poolMap.get("car"), pool, makeRng(9)));
  assert.equal(buildOptions(poolMap.get("car"), pool.slice(0, 2), makeRng(1)), null);
  const adv = toPoolItem("rarely", E(["rzadko"], ["adv"], "B1", 44));
  const o = buildOptions(adv, [...pool, adv], makeRng(4));
  assert.equal(o.options.length, 4, "brak przysłówków w puli → zmyłki z innych części mowy");
});
test("buildQuestion / gradeAnswer: dobra, zła odpowiedź i „Nie wiem”", () => {
  const q = buildQuestion(poolMap.get("oath"), pool, makeRng(5), { source: "list", sentence: "He swore an oath." });
  assert.equal(q.lemma, "oath"); assert.equal(q.source, "list"); assert.equal(q.sentence, "He swore an oath.");
  const good = q.options.findIndex((o) => o.correct), bad = q.options.findIndex((o) => !o.correct);
  assert.deepEqual(gradeAnswer(q, good), { correct: true, correctText: "przysięga" });
  assert.equal(gradeAnswer(q, bad).correct, false); assert.equal(gradeAnswer(q, null).correct, false); assert.equal(gradeAnswer(q, 99).correct, false);
});

test("nextQuestion: pierwsze słowo z listy, ponowne (po błędzie) ze słownika; bez powtórek; bez listy tylko słownik", () => {
  const settings = { difficulty: "medium" }, rng = makeRng(11), asked = new Set();
  const hw = [{ lemma: "surge", lastAskedAt: 0, lastCorrect: null, sentence: "A surge of anger." }];
  const q1 = nextQuestion({ hardWords: hw, pool, poolMap, settings, rng, asked, fromList: true });
  assert.equal(q1.lemma, "surge"); assert.equal(q1.source, "list"); assert.equal(q1.sentence, "A surge of anger.");
  const q2 = nextQuestion({ hardWords: hw, pool, poolMap, settings, rng, asked, fromList: false });       // „inne słówko ze słownika”
  assert.equal(q2.source, "dictionary"); assert.notEqual(q2.lemma, "surge");
  const seen = new Set([q1.lemma, q2.lemma]);
  for (let i = 0; i < 10; i++) { const q = nextQuestion({ hardWords: hw, pool, poolMap, settings, rng, asked, fromList: false }); if (!q) break; assert.ok(!seen.has(q.lemma), `powtórka: ${q.lemma}`); seen.add(q.lemma); }
  const q3 = nextQuestion({ hardWords: [], pool, poolMap, settings, rng, asked: new Set(), fromList: true });
  assert.equal(q3.source, "dictionary", "pusta lista → słownik");
  assert.equal(nextQuestion({ hardWords: [], pool: [], poolMap: new Map(), settings, rng }), null);
});
test("nextQuestion: słowo z listy spoza puli (np. wyrażenie) jest pomijane — pytanie ze słownika", () => {
  const q = nextQuestion({ hardWords: [{ lemma: "look after", lastAskedAt: 0 }], pool, poolMap, settings: {}, rng: makeRng(3), fromList: true });
  assert.equal(q.source, "dictionary");
});

test("build: zipf trafia do słownika jako z (dziesiąte części), maksimum z duplikatów, bez zipf brak pola", () => {
  const { entries, phrases } = buildCompact([
    { word: "house", meaning: ["dom"], zipf: 5.46 }, { word: "House", meaning: ["dom"], zipf: 5.9 }, { word: "tree", meaning: ["drzewo"] },
    { word: "look after", meaning: ["opiekować się"], zipf: 4.1 }
  ]);
  assert.equal(entries.house.z, 59); assert.equal(entries.tree.z, undefined); assert.equal(phrases["look after"].z, undefined, "wyrażenia nie mają częstości");
});
