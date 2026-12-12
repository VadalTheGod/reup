// Czytnik: otwieranie i zamykanie książki, paski, pełny ekran.
import * as store from "./db.js";
import ePub from "epubjs";
import { normalizePhrase } from "./phrases.js";
import { normalizeWord, sentenceAround } from "./lemma.js";
import { flattenToc, makeSpineIndexOf } from "./toc.js";
import { clampSize } from "./appearance.js";
import { S } from "./state.js";
import { hideAppearance, setAppearance, styleBookDoc } from "./appearance-ui.js";
import { extractCover } from "./covers.js";
import { $, toast } from "./dom.js";
import { touchQuery } from "./env.js";
import { closeAllLayers, openLayer, replaceLayer } from "./layers.js";
import { renderLibrary } from "./library.js";
import { flushSave, scheduleSave } from "./progress.js";
import { hideToc, updateChapter } from "./toc-ui.js";
import { blockContext, hidePopover, showTranslation, wordFromPoint } from "./translation.js";
import { acquireWake, releaseWake } from "./wakelock.js";

/* ---------- czytnik ---------- */
function showReaderChrome(on) {
  $("library-view").classList.toggle("hidden", on);
  $("reader-view").classList.toggle("hidden", !on);
  for (const id of ["back-library", "open-toc", "open-appearance", "topbar-chapter"]) $(id).classList.toggle("hidden", !on);
  for (const id of ["add-book", "open-settings"]) $(id).classList.toggle("hidden", on);
  document.body.classList.toggle("in-reader", on);
  document.body.classList.toggle("immersive", on && touchQuery.matches);    // na dotyku czytamy bez pasków; środek/góra/dół ekranu je przywołują
}

/** Dotyk: przywołuje/ukrywa górny pasek. Gdy otwarte jest tłumaczenie, najpierw je zamyka. */
export function toggleChrome() {
  if (!touchQuery.matches) return;
  const pop = $("translation-popover");
  if (!pop.classList.contains("hidden")) { hidePopover(); return; }
  document.body.classList.toggle("immersive");
}

function setProgress(percent) {
  $("progress-label").textContent = `${percent}% książki`;
  const sl = $("progress-slider");
  sl.value = String(percent);
  sl.style.setProperty("--p", `${percent}%`);
}

async function enterFullscreen() {
  if (!touchQuery.matches || !S.fullscreenPref || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  try { await document.documentElement.requestFullscreen({ navigationUI: "hide" }); } catch { /* odmowa lub brak obsługi — czytamy bez pełnego ekranu */ }
}

export async function leaveFullscreen() {
  if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { /* ignoruj */ } }
}

export async function openBook(id, { fromGate = false } = {}) {
  enterFullscreen();                    // musi nastąpić od razu po dotknięciu okładki (wymóg przeglądarki: gest użytkownika)
  const token = ++S.openToken;
  try {
    const [record, data] = await Promise.all([store.getBook(id), store.getBookData(id)]);
    if (!record || !data) { toast("Nie znaleziono danych książki.", true); return; }
    if (token !== S.openToken) return;
    await flushSave();
    S.currentBookRecord = record;
    showReaderChrome(true);
    $("reader-book-title").textContent = record.title;
    $("epub-viewer").innerHTML = "";
    setProgress(Math.round(record.progress || 0));
    if (S.bookObject) { try { S.bookObject.destroy(); } catch { /* ignoruj */ } }
    const book = S.bookObject = ePub(data.slice(0));
    S.rendition = book.renderTo("epub-viewer", { width: "100%", height: "100%", flow: "paginated", spread: "none", allowScriptedContent: false });
    S.rendition.themes.fontSize(`${S.appearance.size}%`);          // reszta wyglądu (kolory, krój, interlinia) trafia do książki przez styleBookDoc()
    S.tocFlat = []; S.tocIndex = -1;
    $("topbar-chapter").textContent = record.title;
    if (fromGate) replaceLayer("gate", "reader", () => closeReader({ fromHistory: true }));
    else openLayer("reader", () => closeReader({ fromHistory: true }));

    const frameTop = (contents) => contents.window.frameElement?.getBoundingClientRect().top || 0;
    // zaznaczenie słowa lub wyrażenia (mysz, długie przytrzymanie)
    S.rendition.on("selected", (_cfiRange, contents) => {
      const selection = contents.window.getSelection();
      const text = (selection?.toString() || "").replace(/\s+/g, " ").trim();
      if (!text) return;
      const isPhrase = /\s/.test(text);
      if (text.length > 60 || (isPhrase ? !normalizePhrase(text) : !normalizeWord(text))) { toast("Nie udało się rozpoznać zaznaczonego słowa.", true); selection.removeAllRanges(); return; }
      const node = selection.anchorNode;
      const startOffset = Math.min(selection.anchorOffset, selection.focusOffset);
      const sentence = node?.nodeType === Node.TEXT_NODE ? sentenceAround(node.data, startOffset) : "";
      const context = !isPhrase && node?.nodeType === Node.TEXT_NODE ? blockContext(node, startOffset) : null;
      let anchorY = null;
      try { anchorY = frameTop(contents) + selection.getRangeAt(0).getBoundingClientRect().top; } catch { /* brak zakresu */ }
      showTranslation(text, sentence, context, anchorY);
      selection.removeAllRanges();
    });
    S.rendition.hooks.content.register((contents) => {
      const doc = contents.document;
      styleBookDoc(doc);
      if (touchQuery.matches) {
        // Na dotyku nie zaznaczamy tekstu: tłumaczenie działa z dotknięcia, a zaznaczenie uruchamiałoby systemowe
        // „Szukaj w Google” / menu kopiowania. Rozpoznawanie słowa pod palcem nie korzysta z zaznaczenia.
        const st = doc.createElement("style");
        st.textContent = "*{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important;-webkit-tap-highlight-color:transparent!important}";
        doc.head.append(st);
        doc.addEventListener("contextmenu", (e) => e.preventDefault());
      }
      // przesunięcie palcem: zmiana strony (jedna strona zawsze)
      let t0 = null;
      doc.addEventListener("touchstart", (ev) => {
        const t = ev.touches[0];
        t0 = ev.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
      }, { passive: true });
      doc.addEventListener("touchend", (ev) => {
        const t = ev.changedTouches[0];
        if (!t0 || !t) return;
        const dx = t.clientX - t0.x, dy = t.clientY - t0.y, dt = Date.now() - t0.at;
        t0 = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 800) {
          S.suppressClickUntil = Date.now() + 450;
          if (dx < 0) S.rendition?.next(); else S.rendition?.prev();
        }
      }, { passive: true });
      // dotknięcie / kliknięcie słowa. Słowo pod palcem ZAWSZE się tłumaczy (także tuż przy górnej i dolnej krawędzi);
      // miejsce bez słowa (przerwa między liniami, margines, interpunkcja) przywołuje/ukrywa pasek
      doc.addEventListener("click", (ev) => {
        if (Date.now() < S.suppressClickUntil) return;
        if (ev.target.closest?.("a")) return;
        if (contents.window.getSelection()?.toString().trim()) return;
        const hit = wordFromPoint(doc, ev.clientX, ev.clientY);
        if (hit) showTranslation(hit.word, hit.sentence, hit.context, frameTop(contents) + ev.clientY);
        else toggleChrome();
      });
      doc.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowLeft") S.rendition?.prev();
        if (ev.key === "ArrowRight") S.rendition?.next();
      });
    });
    S.rendition.on("relocated", (location) => {
      if (!location?.start || token !== S.openToken) return;
      const total = book.spine?.length || 1;
      let fraction = location.start.percentage;
      if (book.locations?.length?.()) fraction = book.locations.percentageFromCfi(location.start.cfi);
      else if (!fraction) fraction = (location.start.index || 0) / total; // przybliżenie do czasu wygenerowania lokalizacji
      const progress = Math.max(0, Math.min(100, Math.round((fraction || 0) * 100)));
      S.lastLocation = location;
      const moved = location.start.cfi !== S.currentBookRecord.cfi;                 // „czytano”, a nie tylko otwarto na tej samej stronie
      S.currentBookRecord.cfi = location.start.cfi;
      S.currentBookRecord.progress = progress;
      setProgress(progress);
      updateChapter(location);
      scheduleSave(id, { cfi: location.start.cfi, progress, ...(moved ? { updatedAt: Date.now() } : {}) });
    });

    await S.rendition.display(record.cfi || undefined);
    acquireWake();
    book.loaded?.navigation?.then((nav) => {                 // spis treści (nie blokuje otwarcia książki)
      if (token !== S.openToken) return;
      S.tocFlat = flattenToc(nav?.toc); S.spineIndexOf = makeSpineIndexOf(book.spine);
      updateChapter(S.lastLocation);
    }).catch(() => {});
    if (!record.hasCover) extractCover(book).then((blob) => blob && token === S.openToken && store.putCover(id, blob)).catch(() => {});   // okładki książek z v0.2 — przy pierwszym otwarciu

    // dokładny postęp: lokalizacje generowane w tle i zapamiętywane
    book.ready.then(async () => {
      if (token !== S.openToken) return;
      if (record.locations) book.locations.load(record.locations);
      else {
        await book.locations.generate(1600);
        if (token === S.openToken) scheduleSave(id, { locations: book.locations.save() });
      }
    }).catch((e) => console.warn("Lokalizacje niedostępne", e));
  } catch (error) {
    console.error(error);
    toast("Nie udało się otworzyć książki.", true);
    await closeReader();
  }
}

/** fromHistory: wywołane przez „Wstecz” (wpis historii już zdjęty). Inaczej: przycisk ← — zdejmujemy wszystkie warstwy. */
export async function closeReader({ fromHistory = false } = {}) {
  if (!fromHistory) closeAllLayers();
  hidePopover(false); hideToc(); hideAppearance();
  S.openToken++;
  releaseWake();
  await flushSave();
  if (S.bookObject) { try { S.bookObject.destroy(); } catch { /* ignoruj */ } }
  S.bookObject = null; S.rendition = null; S.currentBookRecord = null; S.lastLocation = null;
  S.tocFlat = []; S.tocIndex = -1;
  leaveFullscreen();
  showReaderChrome(false);
  await renderLibrary();
}

export function changeFont(delta) {
  setAppearance({ size: clampSize(S.appearance.size + delta) });
}
