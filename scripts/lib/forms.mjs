// Formy odmienione z bazy źródłowej (tabela forms: entry_id, form, tags) → zwarta mapa form → hasło podstawowe.
// Tagi pochodzą z Wiktionary (np. ["plural"], ["participle","past"]); kody są krótkie, bo mapa ma kilkadziesiąt tysięcy wpisów.
import { normalizeWord } from "../../src/lemma.js";

/** Tagi, przy których forma jest bezwartościowa dla czytelnika (błędy pisowni, zapisy fonetyczne, dialektyczne „eye dialect”). */
export const EXCLUDED_TAGS = new Set(["misspelling", "pronunciation-spelling", "eye-dialect", "nonstandard-spelling"]);

export function parseTags(raw) {
  if (Array.isArray(raw)) return raw.filter((t) => typeof t === "string");
  if (typeof raw !== "string" || !raw.trim()) return [];
  try { const j = JSON.parse(raw); return Array.isArray(j) ? j.filter((t) => typeof t === "string") : []; } catch { return []; }
}

/** Krótki kod rodzaju formy ("" = nieznany — forma jest zachowana, ale bez podpisu). */
export function formCode(tags) {
  const t = new Set(tags);
  if (t.has("plural")) return "pl";
  if (t.has("comparative")) return "comp";
  if (t.has("superlative")) return "sup";
  if (t.has("participle") && t.has("present")) return "ing";
  if (t.has("participle") && t.has("past")) return "pp";
  if (t.has("past")) return "past";
  if (t.has("third-person") || (t.has("present") && t.has("singular"))) return "3sg";
  if (t.has("participle")) return "part";
  if (t.has("archaic") || t.has("obsolete") || t.has("dated")) return "arch";
  if (t.has("alternative")) return "alt";
  return "";
}

/**
 * rows: iterowalne { form, lemma, tags } (tags: tekst JSON lub tablica).
 * keepLemmas: zbiór haseł, dla których zachowujemy formy (hasła ze słownika + pierwsze słowa wyrażeń).
 * Zwraca { forms, stats }: forms = { forma: "hasło|kod" | ["hasło|kod", …] }.
 */
export function buildForms(rows, keepLemmas) {
  const acc = createAccumulator(keepLemmas);
  for (const r of rows) acc.add(r);
  return acc.finish();
}

/** To samo dla iteratora asynchronicznego (strumień wierszy z bazy). */
export async function buildFormsAsync(rows, keepLemmas) {
  const acc = createAccumulator(keepLemmas);
  for await (const r of rows) acc.add(r);
  return acc.finish();
}

function createAccumulator(keepLemmas) {
  const map = new Map();
  const stats = { read: 0, kept: 0, excluded: 0, skippedLemma: 0, same: 0, multiword: 0, unknownTags: new Map() };
  const add = (r) => {
    stats.read++;
    const lemma = normalizeWord(r.lemma);
    const form = typeof r.form === "string" && !/\s/.test(r.form.trim()) ? normalizeWord(r.form) : "";
    if (!form) { stats.multiword++; return; }
    if (!lemma || !keepLemmas.has(lemma)) { stats.skippedLemma++; return; }
    if (form === lemma) { stats.same++; return; }
    const tags = parseTags(r.tags);
    if (tags.some((t) => EXCLUDED_TAGS.has(t))) { stats.excluded++; return; }
    const code = formCode(tags);
    if (!code) for (const t of tags) stats.unknownTags.set(t, (stats.unknownTags.get(t) || 0) + 1);
    const entry = `${lemma}|${code}`;
    const cur = map.get(form);
    if (!cur) { map.set(form, [entry]); return; }
    const i = cur.findIndex((e) => e.split("|")[0] === lemma);
    if (i < 0) cur.push(entry);
    else if (code && cur[i] === `${lemma}|`) cur[i] = entry;          // ten sam lemat: lepszy (opisany) wpis
  };
  const finish = () => {
    const forms = Object.create(null);
    for (const [f, list] of map) forms[f] = list.length === 1 ? list[0] : list;
    stats.kept = map.size;
    return { forms, stats };
  };
  return { add, finish };
}
