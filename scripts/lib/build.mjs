// Redukcja surowych danych słownikowych do zwartej bazy EN → PL. Czyste funkcje (testowane).
import { normalizeWord } from "../../src/lemma.js";
import { normalizePhrase } from "../../src/phrases.js";
import { isDefaultWikiUrl, safeWikiUrl } from "../../src/wiki.js";

export const MAX_MEANINGS = 8;

const pick = (obj, names) => { for (const n of names) if (obj[n] != null && obj[n] !== "") return obj[n]; return undefined; };

/** Akceptuje format z v0.1 ({word, meaning[], partOfSpeech[], level}) oraz kilka zbliżonych nazw pól. */
export function normalizeEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const word = pick(raw, ["word", "headword", "en", "english", "term"]);
  if (typeof word !== "string") return null;
  const meaningRaw = pick(raw, ["meaning", "meanings", "pl", "polish", "translation", "translations"]);
  const meanings = (Array.isArray(meaningRaw) ? meaningRaw : [meaningRaw])
    .filter((m) => typeof m === "string")
    .map((m) => m.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const posRaw = pick(raw, ["partOfSpeech", "pos"]);
  const pos = (Array.isArray(posRaw) ? posRaw : [posRaw]).filter((p) => typeof p === "string" && p.trim()).map((p) => p.trim());
  const level = typeof raw.level === "string" ? raw.level.trim() : "";
  const urlRaw = pick(raw, ["url", "wiki_url", "wikiUrl", "wiktionary_url"]);
  const zRaw = Number(pick(raw, ["zipf", "freq"]));
  return { word, meanings, pos, level, url: typeof urlRaw === "string" ? urlRaw.trim() : "", zipf: Number.isFinite(zRaw) && zRaw > 0 ? zRaw : null };
}

/**
 * Zwraca { entries, phrases, stats }. `entries` — pojedyncze słowa angielskie; `phrases` — wyrażenia 2–4-wyrazowe
 * (look after, find out…). Oba tylko z co najmniej jednym polskim tłumaczeniem.
 */
export function buildCompact(rawRecords) {
  const entries = Object.create(null), phrases = Object.create(null);
  const stats = { read: 0, kept: 0, phrases: 0, customUrls: 0, rejectedUrls: 0, droppedInvalid: 0, droppedNoMeaning: 0, droppedMultiword: 0, merged: 0 };
  for (const raw of rawRecords) {
    stats.read++;
    const e = normalizeEntry(raw);
    if (!e) { stats.droppedInvalid++; continue; }
    const multi = /\s/.test(e.word.trim());
    let key, target;
    if (multi) {
      const toks = normalizePhrase(e.word);
      if (!toks) { stats.droppedMultiword++; continue; }   // za długie lub z niepoprawnymi znakami
      key = toks.join(" "); target = phrases;
    } else {
      key = normalizeWord(e.word); target = entries;
      if (!key) { stats.droppedInvalid++; continue; }
    }
    if (!e.meanings.length) { stats.droppedNoMeaning++; continue; }
    if (!target[key]) target[key] = { m: [], p: [], l: e.level }; else stats.merged++;
    const t = target[key];
    if (e.zipf != null && !multi) { const z = Math.round(e.zipf * 10); if (!(t.z >= z)) t.z = z; }   // częstość słowa (skala zipf ×10, maks. z duplikatów)
    if (e.url && !t.u) {                                           // zapisujemy tylko adresy inne niż standardowy (oszczędność miejsca)
      if (!safeWikiUrl(e.url)) stats.rejectedUrls++;
      else if (!isDefaultWikiUrl(key, e.url)) { t.u = safeWikiUrl(e.url); stats.customUrls++; }
    }
    for (const m of e.meanings) if (t.m.length < MAX_MEANINGS && !t.m.includes(m)) t.m.push(m);
    for (const p of e.pos) if (!t.p.includes(p)) t.p.push(p);
    if (!t.l && e.level) t.l = e.level;
  }
  for (const group of [entries, phrases]) for (const v of Object.values(group)) { if (!v.p.length) delete v.p; if (!v.l) delete v.l; }
  stats.kept = Object.keys(entries).length;
  stats.phrases = Object.keys(phrases).length;
  return { entries, phrases, stats };
}

/** Wydobywa tablicę rekordów z zawartości jednego pliku JSON (tablica albo obiekt). */
export function recordsFromJson(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") return Object.values(data);
  return [];
}
