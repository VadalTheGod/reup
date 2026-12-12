// Podgląd pytań „Rozgrzewki” na prawdziwym słowniku — do oceny jakości przed użyciem w aplikacji.
// Użycie: npm run quiz-sample -- [--n 30] [--difficulty easy|medium|hard] [--seed 1] [--file public/dictionary/krumeto.json]
import { readFile } from "node:fs/promises";
import { buildPool, poolStats, nextQuestion, makeRng, DIFFICULTIES } from "../src/quiz.js";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const file = arg("file", "public/dictionary/krumeto.json");
const n = Number(arg("n", 30)), difficulty = arg("difficulty", "medium"), seed = Number(arg("seed", 1));
if (!(difficulty in DIFFICULTIES)) { console.error(`Poziom: ${Object.keys(DIFFICULTIES).join(" | ")}`); process.exit(1); }

let data;
try { data = JSON.parse(await readFile(file, "utf8")); } catch (e) { console.error(`Nie można wczytać ${file}: ${e.message}\nNajpierw: npm run build-dictionary`); process.exit(1); }
const entries = new Map(Object.entries(data.entries || {}).map(([lemma, e]) => [lemma, { translations: e.m || [], pos: e.p || [], level: e.l || "", z: Number.isFinite(e.z) ? e.z : null }]));
const pool = buildPool(entries), poolMap = new Map(pool.map((p) => [p.lemma, p]));
const st = poolStats(pool);
console.log(`Pula pytań: ${st.total} słów (z ${entries.size} haseł) — łatwe ${st.easy}, średnie ${st.medium}, trudne ${st.hard}; z częstością: ${st.withFrequency}.`);
if (!st.withFrequency) console.log("UWAGA: słownik nie ma danych o częstości słów (pole z) — trudność wynika tylko z poziomów CEFR (mała pula). Przebuduj: npm run remap && npm run build-dictionary.");
if (!st.total) process.exit(2);

const rng = makeRng(seed), asked = new Set();
console.log(`\n${n} przykładowych pytań (poziom: ${DIFFICULTIES[difficulty].label}, ziarno ${seed}) — * = poprawna odpowiedź:\n`);
for (let i = 1; i <= n; i++) {
  const q = nextQuestion({ hardWords: [], pool, poolMap, settings: { difficulty }, rng, asked, fromList: false });
  if (!q) { console.log("(brak kolejnych pytań)"); break; }
  const item = poolMap.get(q.lemma);
  console.log(`${String(i).padStart(2)}. ${q.lemma.padEnd(16)} [${item.pos.join("/")}${item.level ? ` ${item.level}` : ""}${item.z != null ? ` zipf ${(item.z / 10).toFixed(1)}` : ""}]  ${q.options.map((o) => (o.correct ? "*" : "") + o.text).join(" | ")}   (znaczenia: ${item.translations.join(", ")})`);
}
