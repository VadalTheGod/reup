// Analiza słownictwa książki względem słownika: czyste funkcje (bez plików) — słownik podaje wywołujący (isCovered).
import { normalizeWord, analyze } from "../../src/lemma.js";

/** Pisane wielką literą także w środku zdania, ale to nie imiona własne — zostają do tłumaczenia. */
export const INCLUDE_ALWAYS = new Set(["i", "i'm", "i'll", "i've", "i'd", "mr", "mrs", "ms", "dr", "st"]);
const TOKEN = /\p{L}[\p{L}'’-]*/gu;

export function splitSentences(text) {
  return String(text).split("\n").flatMap((para) => para.split(/(?<=[.!?…]["”’']?)\s+/u)).map((s) => s.trim()).filter(Boolean);
}

/** Wycinek zdania wokół pozycji, przycięty do `max` znaków (z wielokropkami). */
export function windowAround(sentence, start, max) {
  if (sentence.length <= max) return sentence;
  const from = Math.max(0, Math.min(start - Math.floor(max / 2), sentence.length - max));
  return `${from > 0 ? "…" : ""}${sentence.slice(from, from + max).trim()}${from + max < sentence.length ? "…" : ""}`;
}

/**
 * chapters: [{ text }]. Opcje: isCovered(słowo) → bool; describeBase(hasło) → tłumaczenia znanego hasła (opcjonalnie);
 * minCount (domyślnie 2), ctxLen (długość przykładu), includeContext.
 */
export function analyzeText(chapters, { isCovered, describeBase = () => [], minCount = 2, ctxLen = 140, includeContext = true } = {}) {
  const types = new Map();
  let tokens = 0;
  for (const ch of chapters) {
    for (const sentence of splitSentences(ch.text)) {
      let idx = 0;
      for (const m of sentence.matchAll(TOKEN)) {
        const raw = m[0], word = normalizeWord(raw);
        if (!word) continue;
        tokens++;
        const t = types.get(word) || { n: 0, lower: 0, capMid: 0, capStart: 0, sample: null };
        t.n++;
        const allCaps = raw.length > 1 && raw === raw.toUpperCase() && raw !== raw.toLowerCase();
        const isCap = raw[0] !== raw[0].toLowerCase();
        if (!allCaps) { if (!isCap) t.lower++; else if (idx === 0) t.capStart++; else t.capMid++; }
        if (includeContext && (!t.sample || (t.sample.length > ctxLen * 1.6 && sentence.length < t.sample.length)) && sentence.length >= 15) t.sample = windowAround(sentence, m.index, ctxLen);
        types.set(word, t);
        idx++;
      }
    }
  }
  const covered = new Map();
  const cov = (w) => { if (!covered.has(w)) covered.set(w, !!isCovered(w)); return covered.get(w); };

  let coveredTokens = 0, coveredTypes = 0;
  const names = [], pool = new Map();
  for (const [w, t] of types) {
    if (cov(w)) { coveredTokens += t.n; coveredTypes++; continue; }
    if (t.lower === 0 && t.capMid > 0 && !INCLUDE_ALWAYS.has(w)) names.push({ word: w, count: t.n });   // wielka litera w środku zdania, nigdy małą: imię/nazwa
    else pool.set(w, t);
  }

  // grupowanie form jednego słowa (scribble / scribbled / scribbling): słowa łączymy, gdy mają wspólną możliwą formę podstawową
  // (wspólną dla ≥ 2 słów albo występującą w tekście) — działa też, gdy samej formy podstawowej w książce nie ma
  const guessesOf = (w) => [...new Set(analyze(w).map((a) => a.lemma))].filter((g) => g !== w);
  const guesses = new Map([...pool.keys()].map((w) => [w, guessesOf(w)]));
  const byGuess = new Map();
  for (const [w, gs] of guesses) for (const g of gs) { if (!byGuess.has(g)) byGuess.set(g, new Set()); byGuess.get(g).add(w); }
  const parent = new Map([...pool.keys()].map((w) => [w, w]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b2) => { const ra = find(a), rb = find(b2); if (ra !== rb) parent.set(rb, ra); };
  for (const [g, set] of byGuess) { const members = [...set]; if (pool.has(g)) members.push(g); if (members.length >= 2) for (const m of members.slice(1)) union(members[0], m); }
  const groups = new Map();
  for (const w of pool.keys()) { const r = find(w); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(w); }

  const items = [];
  for (const members of groups.values()) {
    const forms = Object.fromEntries(members.map((w) => [w, pool.get(w).n]).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])));
    const root = [...members].sort((x, y) => x.length - y.length || x.localeCompare(y))[0];
    const support = new Map();                                           // możliwa forma podstawowa → przez ile form wskazana
    for (const w of members) for (const g of guesses.get(w)) support.set(g, (support.get(g) || 0) + 1);
    const ranked = [...support].sort((x, y) => y[1] - x[1] || x[0].length - y[0].length || x[0].localeCompare(y[0])).map(([g]) => g);
    const known = ranked.find((g) => cov(g) && describeBase(g).length);
    const top = members.reduce((best, w) => (pool.get(w).n > pool.get(best).n ? w : best), members[0]);
    items.push({ root, forms, count: members.reduce((n, w) => n + pool.get(w).n, 0), baseGuesses: ranked.filter((g) => g !== root && !cov(g)).slice(0, 3), ...(known ? { knownBase: { word: known, translations: describeBase(known) } } : {}), sentence: includeContext ? pool.get(top).sample || "" : "" });
  }
  items.sort((a, b) => b.count - a.count || a.root.localeCompare(b.root));
  names.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
  const words = items.filter((i) => i.count >= minCount), rare = items.filter((i) => i.count < minCount);
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  return {
    stats: { tokens, types: types.size, coveredTokens, coveredTypes, coveragePct: pct(coveredTokens, tokens), typeCoveragePct: pct(coveredTypes, types.size), nameTypes: names.length, words: words.length, rare: rare.length },
    words, rare, names
  };
}

/** Dzieli listę na paczki po `size` pozycji z kolejnymi numerami (id) — format plików dla tłumacza. */
export function toBatches(words, size, book) {
  const n = Math.max(1, Math.ceil(words.length / size));
  return Array.from({ length: words.length ? n : 0 }, (_, k) => ({
    format: "reup-missing-words", book, batch: k + 1, of: n,
    words: words.slice(k * size, (k + 1) * size).map((w, i) => ({ id: k * size + i + 1, forms: w.forms, count: w.count, ...(w.baseGuesses.length ? { baseGuesses: w.baseGuesses } : {}), ...(w.knownBase ? { knownBase: w.knownBase } : {}), ...(w.sentence ? { sentence: w.sentence } : {}) }))
  }));
}
