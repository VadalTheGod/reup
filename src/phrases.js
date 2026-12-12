// Wyrażenia wielowyrazowe (look after, find out, in front of): normalizacja, indeks i dopasowanie w tekście.
// Czyste funkcje bez DOM — testowane w tests/unit.
import { analyze, normalizeWord } from "./lemma.js";

export const MAX_PHRASE_WORDS = 4;
// Partykuły czasowników frazowych — tylko przy nich dopuszczamy dopełnienie „w środku” (look it up).
export const PARTICLES = new Set(["up", "out", "off", "on", "in", "down", "away", "back", "over", "around", "through", "along", "apart", "aside", "forward", "together"]);
const PRONOUNS = new Set(["it", "them", "me", "him", "her", "us", "you", "this", "that", "these", "those", "something", "someone", "everything", "one"]);
const DETERMINERS = new Set(["the", "a", "an", "my", "your", "his", "her", "its", "our", "their", "this", "that", "these", "those"]);

/** "Look  after" → ["look","after"]; null, jeśli to nie jest 2–4-wyrazowe wyrażenie złożone z poprawnych słów. */
export function normalizePhrase(raw) {
  const toks = String(raw ?? "").trim().split(/\s+/).map(normalizeWord);
  return toks.length >= 2 && toks.length <= MAX_PHRASE_WORDS && toks.every(Boolean) ? toks : null;
}

export function tokenize(text) {
  const out = [];
  const re = /\p{L}[\p{L}'’-]*/gu;
  let m;
  while ((m = re.exec(text))) { const word = normalizeWord(m[0]); if (word) out.push({ word, start: m.index, end: m.index + m[0].length }); }
  return out;
}

/** Możliwe formy pierwszego słowa wyrażenia: słowo wprost + podstawy czasownikowe (looked → look). */
export function firstWordForms(word) {
  return [word, ...analyze(word).filter((a) => a.pos?.includes("verb")).map((a) => a.lemma)];
}

/** Domyślnie reguły (firstWordForms); słownik z prawdziwymi formami podaje własną funkcję. */
const DEFAULT_FIRST_FORMS = firstWordForms;

/** Indeks: pierwsze słowo → lista wyrażeń (tablice słów). `keys` — iterowalne klucze typu "look after". */
export function buildPhraseIndex(keys) {
  const index = new Map();
  for (const key of keys) {
    const toks = normalizePhrase(key);
    if (!toks) continue;
    if (!index.has(toks[0])) index.set(toks[0], []);
    index.get(toks[0]).push(toks);
  }
  return index;
}

const gapOk = (g) => (g.length === 1 && PRONOUNS.has(g[0].word)) || (g.length === 2 && DETERMINERS.has(g[0].word));

function matchFrom(text, tokens, s, p) {
  const noBreak = (a, b) => !/[.!?;:…\n]/.test(text.slice(tokens[a].end, tokens[b].start));
  // 1) wyrazy obok siebie
  let idx = [s];
  for (let k = 1; k < p.length; k++) {
    const t = tokens[s + k];
    if (!t || t.word !== p[k] || !noBreak(s + k - 1, s + k)) { idx = null; break; }
    idx.push(s + k);
  }
  if (idx) return { idx, gap: false };
  // 2) czasownik frazowy z dopełnieniem w środku: look it up, look the word up
  if (p.length === 2 && PARTICLES.has(p[1])) {
    for (const gap of [1, 2]) {
      const j = s + gap + 1, t = tokens[j];
      if (t && t.word === p[1] && gapOk(tokens.slice(s + 1, j)) && noBreak(s, j)) return { idx: [s, j], gap: true };
    }
  }
  return null;
}

/**
 * Wyrażenia z indeksu, w których uczestniczy słowo na pozycji `offset` w `text`.
 * Słowo w „dopełnieniu w środku” (it w „look it up”) NIE jest uczestnikiem — nie pokazujemy wyrażenia po kliknięciu „it”.
 * Zwraca [{ phrase, surface, start, end, gap }], dłuższe wyrażenia pierwsze.
 */
export function findPhrases(text, offset, index, firstForms = DEFAULT_FIRST_FORMS) {
  const tokens = tokenize(text);
  let i = tokens.findIndex((t) => offset >= t.start && offset < t.end);
  if (i < 0) i = tokens.findIndex((t) => offset === t.end);
  if (i < 0) return [];
  const found = [], seen = new Set();
  for (let s = Math.max(0, i - 6); s <= i; s++) {
    for (const fw of firstForms(tokens[s].word)) {
      for (const p of index.get(fw) || []) {
        const m = matchFrom(text, tokens, s, p);
        if (!m || !m.idx.includes(i)) continue;
        const key = `${p.join(" ")}@${s}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const first = tokens[m.idx[0]], last = tokens[m.idx.at(-1)];
        found.push({ phrase: p.join(" "), surface: m.gap ? `${first.word} … ${last.word}` : text.slice(first.start, last.end).replace(/\s+/g, " "), start: first.start, end: last.end, gap: m.gap, size: p.length });
      }
    }
  }
  return found.sort((a, b) => b.size - a.size);
}
