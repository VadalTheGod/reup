// Trudne słówka: przycisk w oknie tłumaczenia i lista.
import * as store from "./db.js";
import { normalizeHardWord } from "./quiz.js";
import { S } from "./state.js";
import { $, el, toast } from "./dom.js";
import { dict } from "./env.js";
import { refreshQuizInfo } from "./gate.js";
import { closeLayer, openLayer } from "./layers.js";

/* ---------- trudne słówka ---------- */
const hardSet = () => new Set(S.hardWords.map((w) => w.lemma));

/** Przycisk „☆ Trudne” przy wyniku: dodaje/usuwa hasło (lub wyrażenie) z listy trudnych słówek. */
export function hardButton(hit) {
  const lemma = hit.matchedWord;
  const b = el("button", "hard-btn");
  b.type = "button";
  const paint = () => { const on = hardSet().has(lemma); b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "★ Na liście trudnych" : "☆ Trudne"; };
  paint();
  b.addEventListener("click", async () => {
    try {
      if (hardSet().has(lemma)) { await store.deleteHardWord(lemma); S.hardWords = S.hardWords.filter((w) => w.lemma !== lemma); toast("Usunięto z trudnych słówek."); }
      else {
        const w = normalizeHardWord({ lemma, addedAt: Date.now(), sentence: S.currentSentence, bookTitle: S.currentBookRecord?.title || "", surface: S.currentWord });
        if (!w) { toast("Nie udało się dodać tego słowa.", true); return; }
        await store.putHardWord(w); S.hardWords.push(w); toast("Dodano do trudnych słówek.");
      }
      paint();
    } catch (e) { console.error(e); toast("Nie udało się zapisać listy trudnych słówek.", true); }
  });
  return b;
}

const showHard = () => { renderHardList(); $("hard-sheet").classList.remove("hidden"); openLayer("hard", hideHard); };

export const hideHard = () => $("hard-sheet").classList.add("hidden");

export const closeHard = () => { hideHard(); closeLayer("hard"); };

export function renderHardList() {
  $("hard-empty").classList.toggle("hidden", S.hardWords.length > 0);
  const sorted = [...S.hardWords].sort((a, b) => b.addedAt - a.addedAt);
  $("hard-list").replaceChildren(...sorted.map((w) => {
    const li = el("li", "hard-item");
    const main = el("div", "hard-main");
    const hits = /\s/.test(w.lemma) ? dict.lookupPhraseText(w.lemma) : dict.lookup(w.lemma).hits;
    main.append(el("div", "hard-lemma", w.lemma));
    if (hits[0]) main.append(el("div", "hard-tr", hits[0].translations.slice(0, 3).join(" · ")));
    if (w.sentence) main.append(el("div", "hard-sentence", `„${w.sentence}”`));
    if (w.bookTitle) main.append(el("div", "hard-book", w.bookTitle));
    const del = el("button", "hard-del", "×");
    del.type = "button"; del.setAttribute("aria-label", `Usuń „${w.lemma}” z listy`);
    del.addEventListener("click", async () => { await store.deleteHardWord(w.lemma); S.hardWords = S.hardWords.filter((x) => x.lemma !== w.lemma); renderHardList(); refreshQuizInfo(); });
    li.append(main, del);
    return li;
  }));
}
