import test from "node:test";
import assert from "node:assert/strict";
import { pushError, formatArgs, buildReport, isoLocal, MAX_ERRORS } from "../../src/diagnostics.js";

test("pushError: najnowsze na końcu, powtórzenia z rzędu scalane z licznikiem, limit długości i liczby wpisów", () => {
  let l = [];
  l = pushError(l, { t: 1, src: "toast", msg: "Nie udało się otworzyć książki." });
  l = pushError(l, { t: 2, src: "toast", msg: "Nie udało się otworzyć książki." });
  assert.deepEqual(l, [{ t: 2, src: "toast", msg: "Nie udało się otworzyć książki.", n: 2 }]);
  l = pushError(l, { t: 3, src: "console", msg: "  zły \n\n stan  " });
  assert.deepEqual(l.map((e) => e.msg), ["Nie udało się otworzyć książki.", "zły stan"]);
  assert.equal(pushError([], { msg: "x".repeat(1000) })[0].msg.length, 300);
  assert.equal(pushError([], { msg: "" })[0].msg, "(pusty komunikat)");
  let big = []; for (let i = 0; i < 50; i++) big = pushError(big, { t: i, src: "a", msg: `błąd ${i}` });
  assert.equal(big.length, MAX_ERRORS); assert.equal(big.at(-1).msg, "błąd 49"); assert.equal(big[0].msg, `błąd ${50 - MAX_ERRORS}`);
  assert.deepEqual(pushError(undefined, { msg: "a" }).length, 1);
});
test("formatArgs: Error, tekst, obiekt, wartości cykliczne", () => {
  assert.equal(formatArgs([new TypeError("zły typ")]), "TypeError: zły typ");
  assert.equal(formatArgs(["a", 5, { x: 1 }]), 'a 5 {"x":1}');
  const cyc = {}; cyc.self = cyc;
  assert.equal(typeof formatArgs([cyc]), "string");
  assert.equal(formatArgs([undefined]), "undefined");
});

const FULL = { version: "0.5.3", ua: "Mozilla/5.0 (Linux; Android 14)", lang: "pl-PL", screen: { w: 412, h: 839, dpr: 2.6 }, standalone: true, touch: true, online: false,
  sw: { state: "aktywny", caches: ["reup-v0.5.3"] }, storage: { persisted: true, usage: 12 * 1048576, quota: 5000 * 1048576 },
  db: { version: 4, books: 3, files: 3, covers: 3, hardWords: 12 },
  dict: { krumeto: { status: "ready", count: 43247, phrases: 1234, forms: 80000, builtAt: "2026-10-30" }, own: { status: "ready", count: 1075, auto: 1028, forms: 600, phrases: 4 } },
  quiz: { settings: { enabled: true, questions: 1, interval: "12h", difficulty: "medium" }, pool: { total: 9000, easy: 2000, medium: 4000, hard: 3000, withFrequency: 8500 } },
  appearance: { theme: "black", size: 110 }, wake: true, fullscreen: true, backup: { text: "3 dni temu (lekka, udostępniona)" },
  errors: [{ t: 1_700_000_000_000, src: "toast", msg: "Nie udało się zapisać postępu czytania.", n: 3 }] };

test("buildReport: wszystkie sekcje i liczby; informacja o prywatności; błędy z licznikiem", () => {
  const r = buildReport(FULL, 1_700_000_100_000);
  const digits = (t) => t.replace(/[\s\u00a0\u202f]/g, "");                       // separator tysięcy zależy od lokalizacji (ICU) — porównujemy same cyfry
  assert.ok(digits(r).includes("(automatycznych1028)") && digits(r).includes("zczęstością8500)") && digits(r).includes("haseł43247"), "liczby bez względu na separator");
  for (const part of ["REUP 0.5.3 — informacje diagnostyczne", "Urządzenie", "Aplikacja", "Dane", "Słownik", "Ustawienia", "Ostatnie błędy (1)",
    "zainstalowana aplikacja", "online: nie", "412×839 @2.6x", "reup-v0.5.3", "zajęte 12 MB z ok. 5000 MB", "wersja 4", "Książek: 3, plików: 3, okładek: 3, trudnych słówek: 12",
    "Krumeto: ready; haseł 43", "Pula Rozgrzewki: 9", "Rozgrzewka: włączona, pytań 1, odstęp 12h, trudność medium", "motyw black, rozmiar 110%",
    "Ostatnia kopia zapasowa: 3 dni temu (lekka, udostępniona)", "[toast] Nie udało się zapisać postępu czytania. (×3)", "nie zawiera tytułów książek"]) assert.ok(r.includes(part), `brak: ${part}`);
});
test("buildReport: brakujące dane nie psują raportu (brak danych), brak błędów → „brak”", () => {
  const r = buildReport({});
  assert.match(r, /REUP \? — informacje/); assert.match(r, /Baza IndexedDB: wersja brak danych/); assert.match(r, /Ostatnie błędy \(0\)\n {2}brak/); assert.doesNotMatch(r, /undefined|NaN|null/);
  assert.match(buildReport({ dict: { krumeto: { status: "error", error: "HTTP 404" } } }), /Krumeto: error \(HTTP 404\)/);
});
test("buildReport: nie zawiera pól, których nie podano (np. tytułów) — tylko to, co w obiekcie informacji", () => {
  const r = buildReport({ ...FULL, books: [{ title: "Tajny Tytuł" }], hardWordList: ["sekret"] });
  assert.ok(!r.includes("Tajny Tytuł") && !r.includes("sekret"));
});
test("isoLocal: format RRRR-MM-DD GG:MM:SS", () => assert.match(isoLocal(0), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/));
