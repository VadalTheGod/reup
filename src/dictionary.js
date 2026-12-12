// Lokalny słownik EN → PL: baza własna (przykłady) + baza Krumeto (zredukowana do EN→PL).
// Moduł nie zależy od DOM ani od bibliotek; korzysta wyłącznie z fetch() względem baseUrl.
import { analyze, normalizeWord, INFLECTIONAL_KINDS } from "./lemma.js";
import { canonicalWikiUrl, safeWikiUrl } from "./wiki.js";
import { buildPool } from "./quiz.js";
import { normalizePhrase, buildPhraseIndex, findPhrases, firstWordForms } from "./phrases.js";

/** Podpisy rodzaju formy (kody z scripts/lib/forms.mjs). */
export const FORM_LABELS = { pl: "liczba mnoga", past: "czas przeszły", pp: "imiesłów przeszły", ing: "forma -ing", "3sg": "3. osoba, l. poj.", comp: "stopień wyższy", sup: "stopień najwyższy", part: "imiesłów", arch: "forma archaiczna", alt: "wariant pisowni" };
/**
 * Jakiej części mowy wymaga hasło, żeby dana forma była możliwa (kody z scripts/lib/forms.mjs). Dane o formach z Wiktionary bywają szersze
 * niż sens (np. „news” jako liczba mnoga przymiotnika „new”) — odczyt niezgodny z częścią mowy hasła pomijamy, tak jak przy regułach.
 */
export const FORM_NEEDS = { pl: ["noun"], "3sg": ["verb"], past: ["verb"], pp: ["verb"], ing: ["verb"], part: ["verb"], comp: ["adj", "adv"], sup: ["adj", "adv"] };
/** Znane błędne „formy” w danych (słowo samo jest pełnoprawnym hasłem): „forma>hasło”. */
export const FALSE_FORMS = new Set(["news>new"]);
/** Wpisy z `auto: true` w bazie własnej (np. uzupełnienia z analizy książek) — nie pochodzą ze słownika, więc są wyraźnie oznaczone. */
export const AUTO_LABEL = "Uzupełnienie · tłumaczenie automatyczne";
export const KRUMETO_FILE = "krumeto.json";
export const OWN_FILE = "own.json";

async function fetchJson(fetchFn, url) {
  let response;
  try { response = await fetchFn(url); } catch { return { status: "error", error: "Brak połączenia z plikiem danych." }; }
  if (response.status === 404) return { status: "missing" };
  if (!response.ok) return { status: "error", error: `Błąd ${response.status}` };
  const text = await response.text();
  // Vite (dev) i część hostingów zwracają index.html z kodem 200 dla brakujących plików.
  if (!text || text.trimStart().startsWith("<")) return { status: "missing" };
  try { return { status: "ready", data: JSON.parse(text) }; }
  catch { return { status: "error", error: "Plik danych jest uszkodzony (niepoprawny JSON)." }; }
}

function mergeInto(map, key, patch) {
  const cur = map.get(key);
  if (!cur) { map.set(key, patch); return; }
  for (const t of patch.translations) if (!cur.translations.includes(t)) cur.translations.push(t);
  for (const p of patch.pos) if (!cur.pos.includes(p)) cur.pos.push(p);
  for (const e of patch.examples) if (!cur.examples.some((x) => x.en === e.en)) cur.examples.push(e);
  if (!cur.level && patch.level) cur.level = patch.level;
  if (!cur.u && patch.u) cur.u = patch.u;
  if (patch.z != null && !(cur.z >= patch.z)) cur.z = patch.z;
  if (patch.auto === false) cur.auto = false;                      // wpis ręczny wygrywa z automatycznym
}

// useInflections: dopasowywanie form odmienionych do haseł (things → thing, went → go).
export function createDictionary({ baseUrl = "./dictionary/", fetchFn = (...a) => fetch(...a), useInflections = true } = {}) {
  let krumeto = new Map();
  let own = new Map();
  let krumetoPhrases = new Map();
  let ownPhrases = new Map();
  let ownForms = new Map();      // odmienione formy wpisów własnych: forma → { lemma, code }
  let phraseIndex = new Map();
  let formsMap = new Map();      // forma → [{ lemma, code }] — prawdziwe formy odmienione z Krumeto
  const state = {
    krumeto: { status: "idle", count: 0, error: "", meta: null },
    own: { status: "idle", count: 0, error: "" }
  };
  let loading = null;

  async function loadKrumeto() {
    const r = await fetchJson(fetchFn, baseUrl + KRUMETO_FILE);
    if (r.status !== "ready") { state.krumeto = { status: r.status, count: 0, error: r.error || "", meta: null }; return; }
    const entries = r.data?.entries;
    if (!entries || typeof entries !== "object") { state.krumeto = { status: "error", count: 0, error: "Nieznany format pliku krumeto.json.", meta: null }; return; }
    const map = new Map();
    for (const [word, e] of Object.entries(entries)) {
      const key = normalizeWord(word);
      if (!key || !Array.isArray(e?.m) || !e.m.length) continue;
      mergeInto(map, key, { translations: [...e.m], pos: [...(e.p || [])], level: e.l || "", examples: [], u: e.u, z: Number.isFinite(e.z) ? e.z : null });
    }
    krumeto = map;
    const pm = new Map();
    for (const [phrase, e] of Object.entries(r.data.phrases || {})) {
      const toks = normalizePhrase(phrase);
      if (toks && Array.isArray(e?.m) && e.m.length) mergeInto(pm, toks.join(" "), { translations: [...e.m], pos: [...(e.p || [])], level: e.l || "", examples: [], u: e.u });
    }
    krumetoPhrases = pm;
    const fm = new Map();
    for (const [form, v] of Object.entries(r.data.forms || {})) {
      const key = normalizeWord(form);
      if (!key) continue;
      const items = (Array.isArray(v) ? v : [v]).filter((x) => typeof x === "string").map((x) => { const [lemma, code = ""] = x.split("|"); return { lemma, code }; }).filter((x) => x.lemma);
      if (items.length) fm.set(key, items);
    }
    formsMap = fm;
    state.krumeto = { status: "ready", count: map.size, phrases: pm.size, forms: fm.size, error: "", meta: r.data.meta || null };
  }

  async function loadOwn() {
    const r = await fetchJson(fetchFn, baseUrl + OWN_FILE);
    if (r.status !== "ready") { state.own = { status: r.status, count: 0, error: r.error || "" }; return; }
    const list = r.data?.entries;
    if (!Array.isArray(list)) { state.own = { status: "error", count: 0, error: "Nieznany format pliku own.json." }; return; }
    const map = new Map(), pm = new Map(), of = new Map();
    for (const e of list) {
      const phraseToks = /\s/.test(String(e?.word ?? "").trim()) ? normalizePhrase(e.word) : null;
      const key = phraseToks ? phraseToks.join(" ") : normalizeWord(e?.word);
      const translations = (Array.isArray(e?.translations) ? e.translations : [e?.translations]).filter((t) => typeof t === "string" && t.trim());
      if (!key || !translations.length) continue;
      const examples = (Array.isArray(e.examples) ? e.examples : []).filter((x) => x && typeof x.en === "string" && typeof x.pl === "string");
      mergeInto(phraseToks ? pm : map, key, { translations, pos: [...(e.pos || [])], level: "", examples, auto: e.auto === true });
      if (!phraseToks) for (const f of Array.isArray(e.forms) ? e.forms : []) {          // formy odmienione wpisu: "them" albo { form, code }
        const form = normalizeWord(typeof f === "string" ? f : f?.form);
        if (form && form !== key && !of.has(form)) of.set(form, { lemma: key, code: typeof f === "object" && typeof f?.code === "string" ? f.code : "" });
      }
    }
    own = map;
    ownPhrases = pm;
    ownForms = of;
    state.own = { status: "ready", count: map.size, phrases: pm.size, forms: of.size, auto: [...map.values()].filter((x) => x.auto).length, error: "" };
  }

  function load() {
    if (!loading) loading = Promise.all([loadKrumeto(), loadOwn()]).then(() => { phraseIndex = buildPhraseIndex([...ownPhrases.keys(), ...krumetoPhrases.keys()]); return state; });
    return loading;
  }

  /**
   * Kolejność wg założeń (baza własna → Krumeto), z uwzględnieniem form odmienionych:
   *  1. baza własna — to samo słowo (dokładnie);
   *  2. Krumeto — słowo wprost oraz hasła podstawowe o zgodnej części mowy (things → thing, went → go);
   *  3. baza własna — hasła podstawowe (rezerwa, np. gdy Krumeto nie jest zainstalowane).
   * W źródle pokazujemy słowo wprost (jeśli jest) i do 2 odczytów od form podstawowych
   * (np. „running”: rzeczownik „bieg” i czasownik „run”). Nic nie jest wybierane za użytkownika.
   */
  function lookup(raw) {
    const query = normalizeWord(raw);
    const result = { query, hits: [], state };
    if (!query) return result;
    // Odmiana: prawdziwe formy z danych (jeśli słownik je ma), a dla słów bez wpisu w formach tylko słowotwórstwo (-ly) i skróty;
    // bez danych o formach (np. sama baza własna) — reguły i tablica form nieregularnych.
    const readings = !useInflections ? [] : formsMap.size
      ? (formsMap.get(query)?.filter((x) => !FALSE_FORMS.has(`${query}>${x.lemma}`)).map((x) => ({ lemma: x.lemma, pos: FORM_NEEDS[x.code] || null, kind: "form", code: x.code })) || analyze(query).filter((a) => !INFLECTIONAL_KINDS.has(a.kind)))
      : analyze(query);
    const hit = (id, label, map, word, via, rule) => { const e = map.get(word); return e && { source: id, label: id === "own" && e.auto ? AUTO_LABEL : label, matchedWord: word, via, ...(rule ? { rule } : {}), ...e, wiki: wikiFor(id, word, e) }; };
    const lemmaHits = (id, label, map, exact) => {
      const out = [];
      for (const r of readings) {
        const h = hit(id, label, map, r.lemma, "lemma", r.kind);
        if (h && r.code) h.formCode = r.code;
        if (!h || out.some((x) => x.matchedWord === r.lemma)) continue;
        if (exact && r.fallback) continue;                                     // „quickly” jest w słowniku — nie dokładamy „quick”
        if (r.pos && h.pos.length && !h.pos.some((p) => r.pos.includes(p))) continue;   // np. „news” ≠ forma od „new”
        out.push(h);
      }
      return out;
    };
    const ownExact = hit("own", "Baza własna", own, query, "exact");
    if (ownExact) { result.hits = [ownExact]; return result; }
    const alias = ownForms.get(query);                       // odmieniona forma wpisu własnego (np. uzupełnienie z analizy książki)
    const ownAlias = alias && hit("own", "Baza własna", own, alias.lemma, "lemma");
    if (ownAlias) { if (alias.code) ownAlias.formCode = alias.code; result.hits = [ownAlias]; return result; }
    const kExact = hit("krumeto", "Krumeto", krumeto, query, "exact");
    const kAll = [...(kExact ? [kExact] : []), ...lemmaHits("krumeto", "Krumeto", krumeto, !!kExact)];
    if (kAll.length) { result.hits = kAll.slice(0, 3); return result; }
    result.hits = lemmaHits("own", "Baza własna", own, false).slice(0, 3);
    return result;
  }

  // Odnośnik do Wiktionary tylko dla wyników z Krumeto (baza własna jest nasza).
  const wikiFor = (source, term, e) => (source === "krumeto" ? safeWikiUrl(e.u) || canonicalWikiUrl(term) : null);

  // Pierwsze słowo wyrażenia: słowo + jego hasła podstawowe (z danych o formach, a gdy ich brak — z reguł).
  const phraseFirstForms = (w) => (formsMap.get(w) ? [w, ...formsMap.get(w).map((x) => x.lemma)] : firstWordForms(w));

  // Wyrażenie: baza własna ma pierwszeństwo przed Krumeto (tak jak przy pojedynczych słowach).
  const phraseHit = (phrase, surface) => {
    const o = ownPhrases.get(phrase), k = krumetoPhrases.get(phrase);
    const [id, label, e] = o ? ["own", "Baza własna", o] : k ? ["krumeto", "Krumeto", k] : [];
    return e ? { source: id, label, matchedWord: phrase, via: "phrase", surface, ...e, wiki: wikiFor(id, phrase, e) } : null;
  };

  /** Wyrażenia wielowyrazowe, w których uczestniczy słowo na pozycji `offset` w `text` (kontekst akapitu). */
  function lookupPhrasesAt(text, offset) {
    if (!phraseIndex.size) return [];
    return findPhrases(text, offset, phraseIndex, phraseFirstForms).map((f) => phraseHit(f.phrase, f.surface)).filter(Boolean).slice(0, 3);
  }

  /** Wyrażenie wpisane/zaznaczone przez użytkownika (np. „look after”, „looked after”); pierwsze słowo może być odmienione. */
  function lookupPhraseText(raw) {
    const toks = normalizePhrase(raw);
    if (!toks) return [];
    const forms = useInflections ? phraseFirstForms(toks[0]) : [toks[0]];
    const out = [];
    for (const f of forms) { const h = phraseHit([f, ...toks.slice(1)].join(" "), toks.join(" ")); if (h && !out.some((x) => x.matchedWord === h.matchedWord)) out.push(h); }
    return out.slice(0, 3);
  }

  /** Pula pytań „Rozgrzewki” z haseł Krumeto (liczona raz): { pool, poolMap } — poolMap: hasło → element puli. */
  let quiz = null;
  function quizPool() {
    if (!quiz) { const pool = buildPool(krumeto); quiz = { pool, poolMap: new Map(pool.map((p) => [p.lemma, p])) }; }
    return quiz;
  }

  return { load, lookup, lookupPhrasesAt, lookupPhraseText, quizPool, get state() { return state; } };
}
