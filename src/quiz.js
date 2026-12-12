// Silnik „Rozgrzewki”: lista trudnych słówek, dobór pytań, zmyłki, ocena. Czyste funkcje (bez DOM) — testowane w tests/unit.
// Losowość jest wstrzykiwana (makeRng) — w testach z ziarnem, w aplikacji Math.random.

export const DIFFICULTIES = { easy: { label: "Łatwe" }, medium: { label: "Średnie" }, hard: { label: "Trudne" } };
export const INTERVALS = {
  always: { label: "Przy każdym otwarciu książki", ms: 0 },
  "12h": { label: "Raz na 12 godzin", ms: 12 * 3600e3 },
  "24h": { label: "Raz na dobę", ms: 24 * 3600e3 }
};
export const DEFAULT_QUIZ = Object.freeze({ enabled: true, questions: 1, interval: "12h", difficulty: "medium", lastPassedAt: 0 });
export const QUIZ_POS = new Set(["noun", "verb", "adj", "adv"]);
export const OPTION_COUNT = 4;

export function normalizeQuizSettings(raw) {
  const q = { ...DEFAULT_QUIZ };
  if (raw && typeof raw === "object") {
    if (typeof raw.enabled === "boolean") q.enabled = raw.enabled;
    if (Number.isInteger(raw.questions) && raw.questions >= 1 && raw.questions <= 5) q.questions = raw.questions;
    if (raw.interval in INTERVALS) q.interval = raw.interval;
    if (raw.difficulty in DIFFICULTIES) q.difficulty = raw.difficulty;
    if (Number.isFinite(raw.lastPassedAt) && raw.lastPassedAt >= 0) q.lastPassedAt = raw.lastPassedAt;
  }
  return q;
}

/** Czy teraz zadać pytania (włączone, a od ostatniego zaliczenia minął wybrany czas). */
export function shouldAsk(settings, now = Date.now()) {
  const s = normalizeQuizSettings(settings);
  if (!s.enabled) return false;
  return s.interval === "always" || now - s.lastPassedAt >= INTERVALS[s.interval].ms;
}

/* ---------- losowość ---------- */
export function makeRng(seed) {                 // mulberry32 — deterministyczny generator do testów
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
export function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- pula pytań ze słownika ---------- */
/** Krótkie, „czyste” tłumaczenie nadające się na opcję odpowiedzi (bez nawiasów, cyfr, długich opisów); inaczej null. */
export function cleanTranslation(raw) {
  const t = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 30 || /[()[\];:/\\<>0-9]/.test(t) || t.split(" ").length > 3) return null;
  return t;
}

/** Przedział trudności: z częstości (zipf ×10 → z), a bez niej z poziomu CEFR; null = nie nadaje się do losowania. */
export function bandOf({ z, level }) {
  if (Number.isFinite(z)) { const zipf = z / 10; return zipf >= 5 ? "easy" : zipf >= 4 ? "medium" : zipf >= 3 ? "hard" : null; }
  if (level === "A1" || level === "A2") return "easy";
  if (level === "B1" || level === "B2") return "medium";
  if (level === "C1" || level === "C2") return "hard";
  return null;
}

/** Element puli z wpisu słownika (lemma, { translations, pos, level, z }) albo null, gdy nie nadaje się na pytanie. */
export function toPoolItem(lemma, e) {
  if (!/^[a-z][a-z'-]+$/.test(lemma)) return null;
  const pos = (e.pos || []).filter((p) => QUIZ_POS.has(p));
  if (!pos.length) return null;                                        // imiona własne, wykrzykniki itd.
  const translations = (e.translations || []).map(cleanTranslation).filter(Boolean);
  if (!translations.length) return null;
  const all = new Set((e.translations || []).map((t) => String(t).toLowerCase().trim()));
  return { lemma, translations: [...new Set(translations)].slice(0, 4), all, pos, level: e.level || "", z: Number.isFinite(e.z) ? e.z : null, band: bandOf({ z: e.z, level: e.level }) };
}

/** Pula z mapy haseł (Map lemma → { translations, pos, level, z }). */
export function buildPool(entries) {
  const pool = [];
  for (const [lemma, e] of entries) { const it = toPoolItem(lemma, e); if (it) pool.push(it); }
  return pool;
}
export const poolStats = (pool) => ({ total: pool.length, easy: pool.filter((p) => p.band === "easy").length, medium: pool.filter((p) => p.band === "medium").length, hard: pool.filter((p) => p.band === "hard").length, withFrequency: pool.filter((p) => p.z != null).length });

/* ---------- trudne słówka ---------- */
export function normalizeHardWord(raw) {
  if (!raw || typeof raw.lemma !== "string") return null;
  const lemma = raw.lemma.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  if (!/^[\p{L}][\p{L}'’ -]{0,59}$/u.test(lemma)) return null;
  const str = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
  return {
    lemma, addedAt: Number.isFinite(raw.addedAt) ? raw.addedAt : 0, sentence: str(raw.sentence, 200), bookTitle: str(raw.bookTitle, 120), surface: str(raw.surface, 60),
    lastAskedAt: Number.isFinite(raw.lastAskedAt) ? raw.lastAskedAt : 0, lastCorrect: typeof raw.lastCorrect === "boolean" ? raw.lastCorrect : null
  };
}

/** Scalanie list (kopia zapasowa): suma po haśle; wcześniejsza data dodania, nowszy wynik pytania. */
export function mergeHardWords(local, incoming) {
  const map = new Map((local || []).map((w) => [w.lemma, w]));
  let added = 0, updated = 0;
  for (const raw of incoming || []) {
    const w = normalizeHardWord(raw);
    if (!w) continue;
    const cur = map.get(w.lemma);
    if (!cur) { map.set(w.lemma, w); added++; continue; }
    const newer = w.lastAskedAt > cur.lastAskedAt ? w : cur;
    const merged = { ...cur, addedAt: Math.min(cur.addedAt || w.addedAt, w.addedAt || cur.addedAt), sentence: cur.sentence || w.sentence, bookTitle: cur.bookTitle || w.bookTitle, surface: cur.surface || w.surface, lastAskedAt: newer.lastAskedAt, lastCorrect: newer.lastCorrect };
    if (JSON.stringify(merged) !== JSON.stringify(cur)) updated++;
    map.set(w.lemma, merged);
  }
  return { words: [...map.values()], added, updated };
}

/* ---------- dobór słowa i opcji ---------- */
const DAY = 86400e3;
/** Słowo z listy trudnych: tylko takie, które da się zapytać (jest w puli); wyższa waga: ostatnio źle, dawno niepytane. */
export function chooseHardWord(hardWords, poolMap, { now = Date.now(), exclude = new Set(), rng }) {
  const cands = hardWords.filter((w) => poolMap.has(w.lemma) && !exclude.has(w.lemma));
  if (!cands.length) return null;
  const weights = cands.map((w) => 1 + (w.lastCorrect === false ? 2 : 0) + Math.min(5, w.lastAskedAt ? (now - w.lastAskedAt) / DAY : 5));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cands.length; i++) { r -= weights[i]; if (r <= 0) return cands[i]; }
  return cands.at(-1);
}

/** Słowo ze słownika w wybranym przedziale trudności (gdy brak — dowolny przedział, gdy brak — cokolwiek z puli). */
export function chooseDictionaryWord(pool, difficulty, { exclude = new Set(), rng }) {
  const free = pool.filter((p) => !exclude.has(p.lemma));
  const inBand = free.filter((p) => p.band === difficulty);
  const anyBand = inBand.length ? inBand : free.filter((p) => p.band);
  const list = anyBand.length ? anyBand : free;
  return list.length ? pick(list, rng) : null;
}

/**
 * Opcje odpowiedzi: poprawne tłumaczenie + 3 zmyłki z innych haseł (ta sama część mowy i podobna częstość),
 * żadna nie jest żadnym tłumaczeniem poprawnego hasła i żadne się nie powtarzają. null, gdy pula za mała.
 */
export function buildOptions(item, pool, rng) {
  const correct = item.translations[0];
  const used = new Set([correct.toLowerCase(), ...item.all]);
  const chosen = [];
  const near = (c) => (item.z != null && c.z != null ? Math.abs(c.z - item.z) <= 10 : item.band != null && c.band === item.band);
  const stages = [                                    // od najbardziej do najmniej „fair” zmyłek
    (c) => c.pos[0] === item.pos[0] && near(c),       // ta sama główna część mowy i podobna częstość
    (c) => c.pos[0] === item.pos[0],
    (c) => c.pos.some((p) => item.pos.includes(p)),
    () => true
  ];
  for (const ok of stages) {
    for (let tries = 0; tries < 600 && chosen.length < OPTION_COUNT - 1; tries++) {
      const c = pool[Math.floor(rng() * pool.length)];
      if (!c || c.lemma === item.lemma || !ok(c)) continue;
      const t = c.translations[0];
      if (used.has(t.toLowerCase())) continue;
      used.add(t.toLowerCase()); chosen.push(t);
    }
    if (chosen.length >= OPTION_COUNT - 1) break;
  }
  if (chosen.length < OPTION_COUNT - 1) return null;
  const options = shuffle([{ text: correct, correct: true }, ...chosen.map((text) => ({ text, correct: false }))], rng);
  return { options, correctText: correct };
}

export function buildQuestion(item, pool, rng, extra = {}) {
  const o = buildOptions(item, pool, rng);
  return o ? { lemma: item.lemma, options: o.options, correctText: o.correctText, translations: item.translations, source: extra.source || "dictionary", sentence: extra.sentence || "" } : null;
}

/**
 * Następne pytanie. fromList=true: najpierw słowo z listy trudnych (jeśli jest takie, które da się zapytać);
 * inaczej (lub gdy listy brak) — słowo ze słownika. null, gdy nie da się ułożyć pytania.
 */
export function nextQuestion({ hardWords = [], pool, poolMap, settings, rng, now = Date.now(), asked = new Set(), fromList = true }) {
  const s = normalizeQuizSettings(settings);
  for (let attempt = 0; attempt < 8; attempt++) {
    let item = null, sentence = "", source = "dictionary";
    if (fromList) {
      const hw = chooseHardWord(hardWords, poolMap, { now, exclude: asked, rng });
      if (hw) { item = poolMap.get(hw.lemma); sentence = hw.sentence; source = "list"; }
    }
    if (!item) item = chooseDictionaryWord(pool, s.difficulty, { exclude: asked, rng });
    if (!item) return null;
    asked.add(item.lemma);
    const q = buildQuestion(item, pool, rng, { source, sentence });
    if (q) return q;
  }
  return null;
}

/** choiceIndex: numer opcji albo null („Nie wiem”). */
export const gradeAnswer = (question, choiceIndex) => ({ correct: Number.isInteger(choiceIndex) && !!question.options[choiceIndex]?.correct, correctText: question.correctText });
