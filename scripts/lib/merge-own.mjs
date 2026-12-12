// Scalanie paczki uzupełnień (tłumaczeń) z bazą własną. Czyste funkcje: wywołujący podaje wiedzę o Krumeto (krumetoKnows).
import { normalizeWord } from "../../src/lemma.js";
import { normalizePhrase } from "../../src/phrases.js";
import { FORM_LABELS } from "../../src/dictionary.js";

export const KNOWN_POS = new Set(["noun", "verb", "adj", "adv", "prep", "conj", "pron", "det", "intj", "num", "name"]);

export function normalizeBatchEntry(raw) {
  if (!raw || typeof raw.word !== "string") return { error: "brak pola word" };
  const text = raw.word.trim();
  const toks = /\s/.test(text) ? normalizePhrase(text) : null;
  const word = toks ? toks.join(" ") : normalizeWord(text);
  if (!word) return { error: `niepoprawne słowo „${text}”` };
  const translations = [...new Set((Array.isArray(raw.translations) ? raw.translations : [raw.translations]).filter((t) => typeof t === "string").map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => t && t.length <= 80))].slice(0, 8);
  if (!translations.length) return { error: `„${word}”: brak tłumaczeń` };
  const forms = [];
  if (!toks) for (const f of Array.isArray(raw.forms) ? raw.forms : []) {
    const form = normalizeWord(typeof f === "string" ? f : f?.form);
    const code = typeof f === "object" && f && f.code in FORM_LABELS ? f.code : "";
    if (form && form !== word && !forms.some((x) => x.form === form)) forms.push({ form, code });
  }
  const pos = (Array.isArray(raw.pos) ? raw.pos : []).filter((p) => KNOWN_POS.has(p));
  return { word, translations, pos, forms, auto: raw.auto !== false };
}

const sameEntry = (a, b) => JSON.stringify([a.translations, a.pos || [], a.forms || []]) === JSON.stringify([b.translations, b.pos || [], b.forms || []]);

/**
 * existing: tablica wpisów own.json; batch: wpisy z paczki; krumetoKnows(słowo) → bool (Krumeto już rozpoznaje to słowo).
 * Zwraca { entries, report }: entries — nowa zawartość (wpisy ręczne w dotychczasowej kolejności, potem automatyczne alfabetycznie).
 */
export function mergeBatch(existing, batch, krumetoKnows) {
  const report = { added: [], updated: [], unchanged: [], skipped: [], formsDropped: [], invalid: [] };
  const byWord = new Map(existing.map((e) => [e.word, e]));
  const seen = new Set();
  for (const raw of batch) {
    const n = normalizeBatchEntry(raw);
    if (n.error) { report.invalid.push(n.error); continue; }
    if (seen.has(n.word)) { report.skipped.push({ word: n.word, reason: "powtórzone w paczce" }); continue; }
    seen.add(n.word);
    if (krumetoKnows(n.word)) { report.skipped.push({ word: n.word, reason: "Krumeto już zna to słowo" }); continue; }
    const cur = byWord.get(n.word);
    if (cur && cur.auto !== true) { report.skipped.push({ word: n.word, reason: "istnieje wpis ręczny w bazie własnej" }); continue; }
    const forms = n.forms.filter((f) => { if (krumetoKnows(f.form)) { report.formsDropped.push(`${f.form} (→ ${n.word}): Krumeto już zna tę formę`); return false; } return true; });
    const entry = { word: n.word, translations: n.translations, ...(n.pos.length ? { pos: n.pos } : {}), ...(forms.length ? { forms } : {}), auto: n.auto };
    if (cur) { if (sameEntry(cur, entry) && cur.auto === entry.auto) report.unchanged.push(n.word); else { report.updated.push(n.word); byWord.set(n.word, entry); } }
    else { report.added.push(n.word); byWord.set(n.word, entry); }
  }
  const all = [...byWord.values()];
  const manualOrder = existing.filter((e) => e.auto !== true).map((e) => e.word);
  const manual = manualOrder.map((w) => byWord.get(w));
  const auto = all.filter((e) => e.auto === true).sort((a, b) => a.word.localeCompare(b.word));
  return { entries: [...manual, ...auto], report };
}
