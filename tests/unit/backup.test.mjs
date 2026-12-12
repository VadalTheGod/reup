import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { sha256Hex, sha256Fallback } from "../../src/hash.js";
import { buildManifest, validateManifest, planImport, backupIsNewer, progressPatch, backupFileName, backupAgeText, needsBackupReminder, reminderText, REMIND_FIRST_DAYS, REMIND_STALE_DAYS, SNOOZE_DAYS } from "../../src/backup.js";
import { canonicalWikiUrl, safeWikiUrl, isDefaultWikiUrl } from "../../src/wiki.js";

const H = (c) => c.repeat(64);

test("SHA-256: implementacja zapasowa zgadza się z node:crypto (różne długości, w tym granice bloków)", async () => {
  for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 1000, 100003]) {
    const b = randomBytes(n);
    assert.equal(sha256Fallback(b), createHash("sha256").update(b).digest("hex"), `n=${n}`);
  }
  assert.equal(sha256Fallback(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(await sha256Hex(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

const lib = [
  { id: "1", hash: H("a"), title: "A", author: "X", fileName: "a.epub", size: 10, addedAt: 1, progress: 40, cfi: "c1", updatedAt: 100 },
  { id: "2", hash: H("b"), title: "B", progress: 10, cfi: "c2", updatedAt: 50 },
  { id: "3", title: "bez odcisku" }
];
test("manifest: lekki bez plików, pełny ze ścieżkami; książki bez odcisku pomijane", () => {
  const l = buildManifest(lib, { fontSize: 120 }, "light", { appVersion: "0.3.0", now: 5 });
  assert.equal(l.books.length, 2); assert.equal(l.settings.fontSize, 120); assert.ok(l.books.every((b) => !("file" in b)));
  assert.equal(l.settings.appearance, undefined, "bez wyglądu w ustawieniach pole nie powstaje");
  const wa = buildManifest(lib, { fontSize: 110, appearance: { theme: "black", size: 110 } }, "light");
  assert.deepEqual(wa.settings, { fontSize: 110, appearance: { theme: "black", size: 110 } });
  assert.deepEqual(l.hardWords, [], "pole trudnych słówek zawsze istnieje (może być puste)");
  const wq = buildManifest(lib, { quiz: { enabled: false } }, "light", { hardWords: [{ lemma: "go" }] });
  assert.deepEqual(wq.settings.quiz, { enabled: false }); assert.deepEqual(wq.hardWords, [{ lemma: "go" }]);
  const f = buildManifest(lib, {}, "full");
  assert.equal(f.books[0].file, `books/${H("a")}.epub`); assert.equal(f.settings.fontSize, 100);
});
test("validateManifest: odrzuca obce/uszkodzone/nowsze", () => {
  assert.ok(validateManifest(buildManifest(lib, {}, "light")));
  for (const bad of [null, {}, { format: "x", books: [] }, { format: "reup-backup", books: [{ hash: "zz" }] }, { format: "reup-backup", version: 99, books: [] }, { format: "reup-backup", books: [], hardWords: "nie tablica" }]) assert.throws(() => validateManifest(bad));
  assert.ok(validateManifest({ format: "reup-backup", books: [] }), "starsze kopie (bez hardWords) są poprawne");
});
test("planImport: nowszy postęp aktualizuje, starszy nie; brak książki → add (pełna) albo pending (lekka)", () => {
  const bk = [
    { hash: H("a"), progress: 90, cfi: "n", updatedAt: 200 },           // nowszy → update
    { hash: H("b"), progress: 5, cfi: "o", updatedAt: 10 },             // starszy → same
    { hash: H("c"), title: "C", file: `books/${H("c")}.epub` },         // brak lokalnie, jest plik → add
    { hash: H("d"), title: "D" },                                       // brak lokalnie, bez pliku → pending
    { hash: H("d"), title: "D" }                                        // duplikat w kopii
  ];
  const p = planImport(lib, bk);
  assert.deepEqual([p.update.length, p.same.length, p.add.length, p.pending.length], [1, 1, 1, 1]);
  assert.equal(p.update[0].id, "1"); assert.deepEqual(progressPatch(p.update[0].bk), { progress: 90, cfi: "n", updatedAt: 200 });
});
test("backupIsNewer: przy równym updatedAt decyduje większy postęp", () => {
  assert.ok(backupIsNewer({ updatedAt: 5, progress: 50 }, { updatedAt: 5, progress: 40 }));
  assert.ok(!backupIsNewer({ updatedAt: 5, progress: 40 }, { updatedAt: 5, progress: 40 }));
  assert.ok(!backupIsNewer({ updatedAt: 4, progress: 99 }, { updatedAt: 5, progress: 1 }));
});
test("nazwy plików kopii", () => {
  const d = new Date("2026-11-02T10:00:00Z");
  assert.equal(backupFileName("light", d), "reup-kopia-lekka-2026-11-02.json"); assert.equal(backupFileName("full", d), "reup-kopia-pelna-2026-11-02.zip");
});
test("Wiktionary: adres standardowy, bezpieczny filtr, porównanie z adresem z bazy", () => {
  assert.equal(canonicalWikiUrl("look after"), "https://en.wiktionary.org/wiki/look_after#English");
  assert.equal(canonicalWikiUrl("café"), "https://en.wiktionary.org/wiki/caf%C3%A9#English");
  assert.ok(safeWikiUrl("https://en.wiktionary.org/wiki/book")); assert.equal(safeWikiUrl("http://en.wiktionary.org/wiki/book"), null);
  for (const bad of ["https://evil.example/wiki/book", "javascript:alert(1)", "https://wiktionary.org.evil.com/x", "", null]) assert.equal(safeWikiUrl(bad), null, String(bad));
  assert.ok(isDefaultWikiUrl("book", "https://en.wiktionary.org/wiki/book#English") === true);
  assert.ok(isDefaultWikiUrl("book", "https://en.wiktionary.org/wiki/Book#English") === false);   // inna strona
  assert.ok(isDefaultWikiUrl("book", "https://en.wiktionary.org/wiki/book") === true);
  assert.ok(isDefaultWikiUrl("book", "https://pl.wiktionary.org/wiki/book") === false);
});

const D = 86400e3, NOW = 1_800_000_000_000;
test("backupAgeText: nigdy / dziś / wczoraj / dni / miesiące (polska odmiana) + rodzaj i sposób zapisu", () => {
  assert.equal(backupAgeText(null, NOW), "nigdy"); assert.equal(backupAgeText({}, NOW), "nigdy");
  assert.equal(backupAgeText({ at: NOW - 3600e3 }, NOW), "dziś"); assert.equal(backupAgeText({ at: NOW - 1.5 * D }, NOW), "wczoraj");
  assert.equal(backupAgeText({ at: NOW - 12 * D }, NOW), "12 dni temu");
  assert.equal(backupAgeText({ at: NOW - 35 * D }, NOW), "1 miesiąc temu"); assert.equal(backupAgeText({ at: NOW - 70 * D }, NOW), "2 miesiące temu");
  assert.equal(backupAgeText({ at: NOW - 160 * D }, NOW), "5 miesięcy temu"); assert.equal(backupAgeText({ at: NOW - 400 * D }, NOW), "13 miesięcy temu");
  assert.equal(backupAgeText({ at: NOW, kind: "light", via: "share" }, NOW), "dziś (lekka, udostępniona)");
  assert.equal(backupAgeText({ at: NOW, kind: "full", via: "download" }, NOW), "dziś (pełna, zapisana w Pobranych)");
  assert.equal(backupAgeText({ at: NOW + 5 * D }, NOW), "dziś", "zegar „w przyszłości” nie daje ujemnych dni");
});
test("needsBackupReminder: brak danych/wyciszenie → null; pierwsza kopia po 7 dniach; kolejne po 30", () => {
  const base = { now: NOW, hasData: true };
  assert.equal(needsBackupReminder({ ...base, hasData: false, oldestDataAt: NOW - 100 * D }), null);
  assert.equal(needsBackupReminder({ ...base, oldestDataAt: NOW - (REMIND_FIRST_DAYS - 1) * D }), null, "dane młodsze niż 7 dni — jeszcze nie przypominamy");
  assert.deepEqual(needsBackupReminder({ ...base, oldestDataAt: NOW - 10 * D }), { reason: "never", days: 10 });
  assert.equal(needsBackupReminder({ ...base }), null, "nieznana data danych — nie nękamy");
  assert.equal(needsBackupReminder({ ...base, lastBackupAt: NOW - (REMIND_STALE_DAYS - 1) * D }), null);
  assert.deepEqual(needsBackupReminder({ ...base, lastBackupAt: NOW - 45 * D }), { reason: "stale", days: 45 });
  assert.equal(needsBackupReminder({ ...base, lastBackupAt: NOW - 45 * D, snoozeUntil: NOW + 1 }), null, "wyciszone");
  assert.deepEqual(needsBackupReminder({ ...base, lastBackupAt: NOW - 45 * D, snoozeUntil: NOW - 1 }), { reason: "stale", days: 45 }, "po wyciszeniu wraca");
  assert.equal(SNOOZE_DAYS, 7);
});
test("reminderText: osobne komunikaty dla „brak kopii” i „stara kopia”", () => {
  assert.match(reminderText({ reason: "never", days: 9 }), /Nie masz jeszcze kopii zapasowej/);
  assert.match(reminderText({ reason: "stale", days: 45 }), /sprzed 45 dni/);
});
