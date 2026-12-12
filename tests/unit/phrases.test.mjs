import test from "node:test";
import assert from "node:assert/strict";
import { normalizePhrase, tokenize, buildPhraseIndex, findPhrases } from "../../src/phrases.js";

const idx = buildPhraseIndex(["look after", "find out", "look up", "in front of", "give up", "take care of", "look forward to"]);
const at = (text, word, nth = 0) => { let o = -1; for (let i = 0; i <= nth; i++) o = text.indexOf(word, o + 1); return findPhrases(text, o, idx).map((f) => f.phrase); };

test("normalizePhrase: 2–4 wyrazy, wielkość liter i spacje", () => {
  assert.deepEqual(normalizePhrase("  Look   AFTER "), ["look", "after"]);
  for (const bad of ["look", "a b c d e", "look 123", "", null]) assert.equal(normalizePhrase(bad), null, String(bad));
});
test("tokenize: pozycje wyrazów", () => {
  assert.deepEqual(tokenize("He's here.").map((t) => t.word), ["he's", "here"]);
});
test("wyrażenie obok siebie, także z odmienionym czasownikiem — każdy jego wyraz je pokazuje", () => {
  for (const w of ["looked", "after"]) assert.deepEqual(at("She looked after the children.", w), ["look after"], w);
  for (const w of ["finds", "out"]) assert.deepEqual(at("He finds out the truth.", w), ["find out"], w);
  assert.deepEqual(at("They are looking after him.", "looking"), ["look after"]);
  assert.deepEqual(at("She takes care of him.", "care"), ["take care of"]);
  assert.deepEqual(at("He stood in front of the house.", "in"), ["in front of"]);
  assert.deepEqual(at("We look forward to it.", "forward"), ["look forward to"]);
});
test("czasownik frazowy z dopełnieniem w środku (zaimek lub rodzajnik + słowo)", () => {
  assert.deepEqual(at("Please look it up.", "look"), ["look up"]);
  assert.deepEqual(at("Please look it up.", "up"), ["look up"]);
  assert.deepEqual(at("Look the word up quickly.", "Look"), ["look up"]);
});
test("słowo w „dopełnieniu” i słowa spoza wyrażenia nie dostają wyrażenia", () => {
  assert.deepEqual(at("Please look it up.", "it"), []);
  assert.deepEqual(at("Look the word up quickly.", "word"), []);
  assert.deepEqual(at("She looked after the children.", "children"), []);
});
test("brak fałszywych dopasowań: granica zdania, za duży odstęp, inne słowa", () => {
  assert.deepEqual(at("Look. After that we left.", "Look"), []);
  assert.deepEqual(at("Look at the sky up there.", "Look"), []);
  assert.deepEqual(at("She looked at the children.", "looked"), []);
});
test("dwa wyrażenia z tym samym słowem: dłuższe pierwsze", () => {
  const i2 = buildPhraseIndex(["look", "look forward", "look forward to"].filter((k) => k.includes(" ")));
  const r = findPhrases("We look forward to it.", 3, i2).map((f) => f.phrase);
  assert.deepEqual(r, ["look forward to", "look forward"]);
});
