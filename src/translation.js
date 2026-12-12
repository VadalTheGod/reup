// Okno tłumaczenia i rozpoznawanie słowa pod palcem.
import { FORM_LABELS } from "./dictionary.js";
import { normalizeWord, wordAt, sentenceAround } from "./lemma.js";
import { normalizePhrase } from "./phrases.js";
import { S } from "./state.js";
import { $, el, toast } from "./dom.js";
import { dict } from "./env.js";
import { hardButton } from "./hardwords.js";
import { closeLayer, openLayer } from "./layers.js";

/* ---------- słownik i okno tłumaczenia ---------- */
export function updateDictStatus() {
  const { krumeto, own } = dict.state;
  const node = $("dict-status");
  node.classList.toggle("warn", krumeto.status !== "ready");
  if (krumeto.status === "ready") {
    const m = krumeto.meta;
    const src = m?.name ? ` Źródło: ${m.name}${m.license ? ` (${m.license})` : ""}.` : "";
    node.textContent = `Słownik offline: Krumeto ${krumeto.count.toLocaleString("pl-PL")} haseł${krumeto.phrases ? `, ${krumeto.phrases.toLocaleString("pl-PL")} wyrażeń` : ""}${krumeto.forms ? `, ${krumeto.forms.toLocaleString("pl-PL")} form` : ""}${own.status === "ready" ? ` · baza własna ${own.count}` : ""}.${src}`;
    if (!krumeto.phrases) { node.classList.add("warn"); node.textContent += " Brak wyrażeń wielowyrazowych (look after, find out…) — przebuduj słownik: node --no-warnings scripts/build-dictionary.mjs"; }
  } else if (krumeto.status === "missing") node.textContent = "Baza Krumeto nie jest zainstalowana — działa tylko baza własna. Zobacz README.";
  else if (krumeto.status === "error") node.textContent = `Nie udało się wczytać bazy Krumeto: ${krumeto.error}`;
}

/** Sekcja jednego wyniku (słowo, forma podstawowa albo wyrażenie). */
function translationSection(hit, note) {
  const section = el("div", "translation-section");
  section.append(el("span", "source-chip", hit.label));
  if (note) section.append(el("div", "lemma-note", note));
  section.append(el("div", "tr-list", hit.translations.join(" · ")));
  const meta = [hit.pos.join(", "), hit.level ? `Poziom ${hit.level}` : ""].filter(Boolean).join(" · ");
  if (meta) section.append(el("div", "translation-meta", meta));
  for (const ex of (hit.examples || []).slice(0, 2)) {
    const line = el("div", "example");
    line.append(el("em", "", ex.en), document.createTextNode(` — ${ex.pl}`));
    section.append(line);
  }
  section.append(hardButton(hit));
  if (hit.wiki) {                                      // wymóg źródła (Krumeto): odnośnik do hasła w Wiktionary
    const a = el("a", "wiki-link", "Wiktionary ↗");
    a.href = hit.wiki; a.target = "_blank"; a.rel = "noopener noreferrer";
    section.append(a);
  }
  return section;
}

/**
 * Kolejność źródeł wg założeń: baza własna → Krumeto. Wyrażenia (look after) są pokazywane PRZED samym słowem,
 * a samo słowo nadal jest widoczne — nic nie jest wybierane za użytkownika.
 */
function renderTranslation() {
  const box = $("translation-result");
  box.replaceChildren();
  const result = S.currentIsPhrase ? { hits: [] } : dict.lookup(S.currentWord);
  for (const ph of S.currentPhrases) {
    const inText = ph.surface && ph.surface !== ph.matchedWord ? ` (w tekście: „${ph.surface}”)` : "";
    box.append(translationSection(ph, `Wyrażenie: ${ph.matchedWord}${inText}`));
  }
  if (S.currentPhrases.length && result.hits.length) box.append(el("div", "lemma-note", `Samo słowo „${S.currentWord}”:`));
  for (const hit of result.hits) {
    box.append(translationSection(hit, hit.via === "lemma" ? `Forma podstawowa: ${hit.matchedWord}${FORM_LABELS[hit.formCode] ? ` (${FORM_LABELS[hit.formCode]})` : ""}` : result.hits.length > 1 ? `Hasło: ${hit.matchedWord}` : ""));
  }
  if (!S.currentPhrases.length && !result.hits.length) {
    box.append(el("div", "tr-list", "Nie znaleziono tłumaczenia."));
    $("translation-meta").textContent = dict.state.krumeto.status === "ready" ? "" : "Baza Krumeto nie jest zainstalowana — sprawdzono tylko bazę własną.";
    return;
  }
  $("translation-meta").textContent = S.currentSentence ? `Kontekst: „${S.currentSentence}”` : "";
}

export function hidePopover(removeLayer = true) {
  $("translation-popover").classList.add("hidden");
  if (removeLayer) closeLayer("popover");
}

export function showTranslation(rawWord, sentence = "", context = null, anchorY = null) {
  const phraseText = /\s/.test(String(rawWord).trim());               // zaznaczono kilka słów → szukamy wyrażenia
  const word = phraseText ? String(rawWord).trim().replace(/\s+/g, " ").toLowerCase() : normalizeWord(rawWord);
  if (!word || (phraseText && !normalizePhrase(word))) { toast("Nie udało się rozpoznać zaznaczonego słowa.", true); return; }
  S.currentWord = word;
  S.currentIsPhrase = phraseText;
  S.currentContext = context;
  S.currentSentence = sentence.slice(0, 180);
  S.currentPhrases = [];
  $("selected-word").textContent = word;
  $("translation-result").textContent = "Sprawdzam słownik…";
  $("translation-meta").textContent = "";
  const pop = $("translation-popover");
  pop.classList.toggle("at-top", anchorY != null && anchorY > window.innerHeight / 2);   // panel po przeciwnej stronie niż dotknięte słowo
  pop.classList.remove("hidden");
  openLayer("popover", () => $("translation-popover").classList.add("hidden"));
  dict.load().then(() => {
    if (S.currentWord !== word) return;
    updateDictStatus();
    S.currentPhrases = phraseText ? dict.lookupPhraseText(word) : context ? dict.lookupPhrasesAt(context.text, context.offset) : [];
    renderTranslation();
  }).catch((err) => { $("translation-result").textContent = "Słownik nie jest dostępny."; $("translation-meta").textContent = err.message; });
}

/** Tekst najbliższego bloku (akapit, pozycja listy…) i pozycja `offset` węzła tekstowego w nim. */
export function blockContext(node, offset) {
  const doc = node.ownerDocument;
  const block = node.parentElement?.closest("p, li, blockquote, h1, h2, h3, h4, h5, h6, td, dd, div") || doc.body;
  const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let pos = 0, found = false, text = "";
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n === node) { pos = text.length + offset; found = true; }
    text += n.data;
  }
  return found ? { text, offset: pos } : null;
}

/* ---------- słowo pod palcem / kursorem ---------- */
export function wordFromPoint(doc, x, y) {
  let node = null, offset = 0;
  if (doc.caretPositionFromPoint) { const p = doc.caretPositionFromPoint(x, y); node = p?.offsetNode; offset = p?.offset ?? 0; }
  else if (doc.caretRangeFromPoint) { const r = doc.caretRangeFromPoint(x, y); node = r?.startContainer; offset = r?.startOffset ?? 0; }
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const hit = wordAt(node.data, offset);
  if (!hit) return null;
  // caret*FromPoint zwraca najbliższą pozycję także dla kliknięcia w puste miejsce — sprawdzamy, że punkt leży na słowie
  const range = doc.createRange();
  range.setStart(node, hit.start); range.setEnd(node, hit.end);
  const onWord = [...range.getClientRects()].some((b) => x >= b.left - 2 && x <= b.right + 2 && y >= b.top - 2 && y <= b.bottom + 2);
  return onWord ? { word: hit.word, sentence: sentenceAround(node.data, hit.start), context: blockContext(node, hit.start) } : null;
}
