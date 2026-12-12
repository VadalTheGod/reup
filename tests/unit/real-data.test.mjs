// Test na PRAWDZIWYM słowniku — uruchamia się tylko, gdy public/dictionary/krumeto.json istnieje (po npm run setup / build-dictionary).
// Sprawdza, co daje samo Krumeto (bez bazy własnej): baza własna rośnie o uzupełnienia użytkownika i nie może zmieniać wyniku tego testu.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createDictionary } from "../../src/dictionary.js";

const FILE = "public/dictionary/krumeto.json";
let text = null;
try { text = await readFile(FILE, "utf8"); } catch { /* brak pliku → testy pominięte */ }
const own = await readFile("public/dictionary/own.json", "utf8");
const EMPTY_OWN = JSON.stringify({ entries: [] });
const make = async (ownText) => { const d = createDictionary({ baseUrl: "http://x/", fetchFn: async (u) => new Response(u.endsWith("krumeto.json") ? text : ownText) }); await d.load(); return d; };

// formy, które dane Krumeto MUSZĄ rozpoznawać (sprawdzone na prawdziwych danych) — porażka tu = regresja
const STRICT = [["things", "thing"], ["went", "go"], ["remembered", "remember"], ["remembering", "remember"], ["gone", "go"], ["children", "child"], ["bigger", "big"], ["studies", "study"]];
// formy, których zgodność z danymi nie jest gwarantowana (luki w tabeli form Wiktionary) — wynik tylko informacyjny
const INFO = [["written", "write"], ["studied", "study"], ["lying", "lie"], ["happily", "happily"], ["was", "be"], ["were", "be"]];

test("prawdziwe Krumeto (bez bazy własnej): formy, które muszą działać", async (t) => {
  if (!text) return t.skip("brak public/dictionary/krumeto.json");
  const d = await make(EMPTY_OWN);
  const lemma = (w) => d.lookup(w).hits.map((h) => h.matchedWord);
  const failed = STRICT.filter(([w, l]) => !lemma(w).includes(l)).map(([w, l]) => `${w} → ${l} (jest: ${lemma(w).join(", ") || "brak"})`);
  assert.deepEqual(failed, [], `Krumeto nie rozpoznaje form: ${failed.join("; ")}`);
  assert.deepEqual(lemma("news"), ["news"]);               // nie „new”
  assert.deepEqual(lemma("quickly"), ["quickly"]);         // bez dokładania „quick”
});

test("prawdziwe Krumeto: formy o niegwarantowanej zgodności (informacyjnie) i ich pokrycie razem z bazą własną", async (t) => {
  if (!text) return t.skip("brak public/dictionary/krumeto.json");
  const k = await make(EMPTY_OWN), all = await make(own);
  const gaps = INFO.filter(([w, l]) => !k.lookup(w).hits.some((h) => h.matchedWord === l)).map(([w]) => w);
  const uncovered = gaps.filter((w) => all.lookup(w).hits.length === 0);
  t.diagnostic(`Krumeto nie wiąże z hasłem podstawowym: ${gaps.length ? gaps.join(", ") : "(brak luk)"}; bez żadnego tłumaczenia (także po uwzględnieniu bazy własnej): ${uncovered.length ? uncovered.join(", ") : "(brak)"}`);
  assert.deepEqual(uncovered, [], `słowa bez tłumaczenia nawet z bazą własną: ${uncovered.join(", ")}`);
});
