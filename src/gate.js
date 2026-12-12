// Rozgrzewka: pytanie o znaczenie słowa przed czytaniem.
import * as store from "./db.js";
import { poolStats, INTERVALS, DIFFICULTIES, shouldAsk, nextQuestion, gradeAnswer } from "./quiz.js";
import { S } from "./state.js";
import { $, el, toast } from "./dom.js";
import { dict } from "./env.js";
import { closeLayer, openLayer } from "./layers.js";
import { openBook } from "./reader.js";

/* ---------- Rozgrzewka (pytanie przed czytaniem) ---------- */
export async function saveQuiz() { try { await store.setSetting("quiz", S.quizSettings); } catch (e) { console.warn("Zapis ustawień Rozgrzewki", e); } }

function fillSelect(id, options, value) {
  const sel = $(id);
  sel.replaceChildren(...options.map(([v, label]) => { const o = el("option", "", label); o.value = String(v); return o; }));
  sel.value = String(value);
}

export function refreshQuizInfo() {
  const { total, easy, medium, hard, withFrequency } = poolStats(dict.quizPool().pool);
  const lines = [`Na liście trudnych: ${S.hardWords.length}.`];
  if (dict.state.krumeto.status !== "ready" || total < 4) lines.push("Brak słownika Krumeto — pytania są niedostępne, książki otwierają się bez Rozgrzewki.");
  else {
    lines.push(`Słów ze słownika do pytań: ${total.toLocaleString("pl-PL")} (łatwe ${easy.toLocaleString("pl-PL")}, średnie ${medium.toLocaleString("pl-PL")}, trudne ${hard.toLocaleString("pl-PL")}).`);
    if (!withFrequency) lines.push("Słownik nie ma danych o częstości słów — trudność wynika tylko z poziomów CEFR (mała pula). Przebuduj słownik: npm run remap, potem npm run build-dictionary.");
  }
  $("quiz-info").textContent = lines.join(" ");
}

export function refreshQuizSettings() {
  $("quiz-enabled").checked = S.quizSettings.enabled;
  fillSelect("quiz-questions", [1, 2, 3, 4, 5].map((n) => [n, String(n)]), S.quizSettings.questions);
  fillSelect("quiz-interval", Object.entries(INTERVALS).map(([k, v]) => [k, v.label]), S.quizSettings.interval);
  fillSelect("quiz-difficulty", Object.entries(DIFFICULTIES).map(([k, v]) => [k, v.label]), S.quizSettings.difficulty);
  for (const id of ["quiz-questions", "quiz-interval", "quiz-difficulty"]) $(id).disabled = !S.quizSettings.enabled;
  refreshQuizInfo();
}

const hideGate = () => $("gate").classList.add("hidden");

/** Zamknięcie bramki bez czytania (przycisk ×, Wstecz). */
export function cancelGate() { hideGate(); closeLayer("gate"); S.gate = null; }

/** Punkt wejścia z biblioteki: pytanie przed czytaniem (jeśli włączone, pora i da się ułożyć pytanie), potem książka. */
export function startReading(bookId) {
  const ready = dict.state.krumeto.status === "ready" && dict.quizPool().pool.length >= 4;
  if (!ready || !shouldAsk(S.quizSettings, Date.now())) { openBook(bookId); return; }
  S.gate = { bookId, need: S.quizSettings.questions, passed: 0, asked: new Set(), q: null, answered: false };
  $("gate").classList.remove("hidden");
  openLayer("gate", () => { hideGate(); S.gate = null; });
  askNext(true);
}

export function askNext(fromList) {
  const { pool, poolMap } = dict.quizPool();
  const q = nextQuestion({ hardWords: S.hardWords, pool, poolMap, settings: S.quizSettings, rng: Math.random, now: Date.now(), asked: S.gate.asked, fromList });
  if (!q) { passGate(false); return; }                  // nie da się ułożyć pytania — nie blokujemy czytania
  S.gate.q = q; S.gate.answered = false;
  $("gate-eyebrow").textContent = S.gate.need > 1 ? `ROZGRZEWKA · ${S.gate.passed + 1} z ${S.gate.need}` : "ROZGRZEWKA";
  $("gate-title").textContent = q.source === "list" ? "Co oznacza to słowo z Twojej listy?" : "Co oznacza to słowo?";
  $("gate-word").textContent = q.lemma;
  const sen = $("gate-sentence");
  sen.textContent = q.sentence ? `„${q.sentence}”` : "";
  sen.classList.toggle("hidden", !q.sentence);
  $("gate-feedback").classList.add("hidden");
  $("gate-idk").classList.remove("hidden"); $("gate-idk").disabled = false;
  $("gate-options").replaceChildren(...q.options.map((o, i) => {
    const b = el("button", "gate-opt", o.text);
    b.type = "button"; b.dataset.index = String(i); b.dataset.correct = String(o.correct);
    b.addEventListener("click", () => answerGate(i));
    return b;
  }));
}

export async function answerGate(choice) {
  if (!S.gate || S.gate.answered) return;
  S.gate.answered = true;
  const q = S.gate.q, r = gradeAnswer(q, choice);
  const hw = S.hardWords.find((w) => w.lemma === q.lemma);
  if (hw) {                                              // wynik pytania zapamiętujemy przy słowie z listy (do ważenia kolejnych losowań)
    hw.lastAskedAt = Date.now(); hw.lastCorrect = r.correct;
    store.putHardWord(hw).catch((e) => console.warn("Zapis wyniku pytania", e));
  }
  if (r.correct) {
    S.gate.passed++;
    if (S.gate.passed >= S.gate.need) { passGate(true); return; }
    askNext(true);                                       // kolejne pytanie (najpierw znów z listy)
    return;
  }
  const opts = [...$("gate-options").children];
  opts.forEach((b, i) => { b.disabled = true; if (q.options[i].correct) b.classList.add("correct"); else if (i === choice) b.classList.add("wrong"); });
  $("gate-idk").classList.add("hidden");
  $("gate-feedback-text").textContent = choice == null ? `Poprawna odpowiedź: „${r.correctText}”. Wylosuję inne słowo.` : `Niestety nie. „${q.lemma}” to „${r.correctText}”. Wylosuję inne słowo.`;
  $("gate-feedback").classList.remove("hidden");
}

/** Zaliczone (albo nie da się układać pytań): zamyka bramkę i otwiera książkę — w tym samym geście użytkownika (pełny ekran). */
function passGate(passed) {
  const bookId = S.gate.bookId;
  hideGate(); S.gate = null;
  if (passed) { S.quizSettings = { ...S.quizSettings, lastPassedAt: Date.now() }; saveQuiz(); toast("Dobrze! Miłego czytania."); }
  openBook(bookId, { fromGate: true });
}
