// Wspólny, zmienny stan aplikacji (jeden obiekt S) — zastępuje zmienne modułowe z dawnego main.js.
import { DEFAULT_APPEARANCE } from "./appearance.js";
import { normalizeQuizSettings } from "./quiz.js";
export const S = {
  rendition: null,
  bookObject: null,
  currentBookRecord: null,
  openToken: 0,
  toastTimer: null,
  appearance: { ...DEFAULT_APPEARANCE },  // motyw, krój, interlinia, marginesy, rozmiar
  tocFlat: [],  // spis treści bieżącej książki (spłaszczony)
  tocIndex: -1,  // bieżący rozdział w tocFlat
  spineIndexOf: () => -1,
  hardWords: [],  // lista trudnych słówek (kopia w pamięci; źródło prawdy: IndexedDB)
  quizSettings: normalizeQuizSettings(null),  // ustawienia „Rozgrzewki”
  gate: null,  // stan bramki: { bookId, need, passed, asked, q, … }
  lastLocation: null,  // ostatnie zdarzenie „relocated” (do podpisu rozdziału po wczytaniu spisu)
  currentWord: "",
  currentSentence: "",
  currentContext: null,  // { text, offset } — tekst bloku i pozycja słowa (do wyrażeń wielowyrazowych)
  currentPhrases: [],
  currentIsPhrase: false,
  coverUrls: [],  // adresy blob: okładek bieżącego widoku biblioteki (zwalniane przy odświeżeniu)
  suppressClickUntil: 0,  // po geście przesunięcia ignorujemy „klik”, który przeglądarka dorzuca
  pending: null,
  saveTimer: null,
  hashing: null,
  ignorePops: 0,  // ile „popstate” pochodzi z naszych własnych history.back()/go()
  wakePref: true,
  wakeLock: null,
  fullscreenPref: true,
  installEvent: null,
  errorLog: [],  // ostatnie błędy aplikacji (do ekranu diagnostycznego)
  lastBackup: null,  // { at, kind: "light"|"full", via: "share"|"download" }
  backupSnoozeUntil: 0,  // do kiedy wyciszone przypomnienie o kopii
  backupTarget: null,  // "share" | "download" | null (automatycznie)
};
