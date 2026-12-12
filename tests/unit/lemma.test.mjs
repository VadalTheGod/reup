import test from "node:test";
import assert from "node:assert/strict";
import { normalizeWord, candidates, analyze, VERB_FORMS, wordAt, sentenceAround } from "../../src/lemma.js";

test("normalizeWord: interpunkcja, wielkość liter, apostrofy", () => {
  assert.equal(normalizeWord("“Hello,”"), "hello");
  assert.equal(normalizeWord("World’s"), "world's");
  assert.equal(normalizeWord("don't."), "don't");
  assert.equal(normalizeWord("Café"), "café");
  assert.equal(normalizeWord("well-known"), "well-known");
});
test("normalizeWord: odrzuca nie-słowa", () => {
  for (const v of ["", "1984", "—", "...", null, undefined]) assert.equal(normalizeWord(v), "");
});
const has = (word, expected) => assert.ok(candidates(word).includes(expected), `${word} → ${expected}; got ${candidates(word)}`);
test("candidates: forma dokładna jest pierwsza", () => {
  assert.equal(candidates("Entered")[0], "entered");
});
test("candidates: odmiany regularne", () => {
  has("entered", "enter"); has("running", "run"); has("stopped", "stop"); has("cities", "city");
  has("happier", "happy"); has("quickly", "quick"); has("boxes", "box"); has("wolves", "wolf");
  has("used", "use"); has("making", "make"); has("studied", "study"); has("larger", "large"); has("biggest", "big");
});
test("candidates: formy nieregularne i dopełniacz", () => {
  has("went", "go"); has("children", "child"); has("was", "be"); has("men", "man"); has("World's", "world"); has("dogs'", "dog");
});
test("candidates: bez duplikatów i bez jednoliterowych", () => {
  const c = candidates("bus");
  assert.equal(new Set(c).size, c.length);
  assert.ok(c.every((x) => x.length > 1));
});
test("wordAt: pozycja w środku, na początku, tuż za słowem", () => {
  const t = "He entered the room.";
  assert.deepEqual(wordAt(t, 5), { word: "entered", start: 3, end: 10 });
  assert.deepEqual(wordAt(t, 3), { word: "entered", start: 3, end: 10 });
  assert.equal(wordAt(t, 10).word, "entered");
  assert.equal(wordAt(t, 19).word, "room");
  assert.equal(wordAt("a  b", 2), null);
  assert.equal(wordAt("", 0), null);
});
test("sentenceAround: wybiera właściwe zdanie i przycina długie", () => {
  const t = "First one. He entered the room. Last.";
  assert.equal(sentenceAround(t, 16), "He entered the room.");
  const long = "word ".repeat(100);
  assert.ok(sentenceAround(long, 250, 100).length <= 102);
});

test("tablica czasowników nieregularnych jest poprawnie wczytana", () => {
  assert.ok(VERB_FORMS.size > 180);
  for (const [form, base] of [["went", "go"], ["found", "find"], ["stood", "stand"], ["written", "write"], ["fought", "fight"], ["was", "be"], ["spoken", "speak"], ["thought", "think"], ["knew", "know"]])
    assert.ok(VERB_FORMS.get(form)?.includes(base), `${form} → ${base}`);
});
test("analyze: przykłady użytkownika i wymagane części mowy", () => {
  const find = (w, lemma) => analyze(w).find((a) => a.lemma === lemma);
  assert.deepEqual(find("things", "thing").pos, ["noun", "verb"]);
  assert.deepEqual(find("remembered", "remember").pos, ["verb"]);
  for (const [w, l] of [["suitably", "suitable"], ["lying", "lie"], ["hoping", "hope"], ["studies", "study"], ["accidentally", "accidental"], ["basically", "basic"], ["tried", "try"]]) assert.ok(find(w, l), `${w} → ${l}`);
  assert.equal(find("quickly", "quick").fallback, true);
});
