// Redukuje surowe dane (data-source/krumeto/*.json albo *.sqlite + mapping.json) do public/dictionary/krumeto.json (tylko EN → PL).
// Użycie: npm run build-dictionary [-- --src <katalog> --out <katalog>]
import { readdir, readFile, writeFile, mkdir, copyFile, stat } from "node:fs/promises";
import path from "node:path";
import { buildCompact, recordsFromJson } from "./lib/build.mjs";
import { copyNotices } from "./lib/notices.mjs";
import { buildFormsAsync } from "./lib/forms.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
const src = path.resolve(args.src || "data-source/krumeto");
const out = path.resolve(args.out || "public/dictionary");

const formJobs = [];   // bazy SQLite z zapytaniem o formy odmienione (czytane strumieniowo po zbudowaniu listy haseł)
let all;
try { all = await readdir(src); } catch { all = []; }
const files = all.filter((f) => f.toLowerCase().endsWith(".json") && !/^(SOURCE|mapping)(\.example)?\.json$/i.test(f)).sort();
const sqliteFiles = all.filter((f) => /\.(sqlite3?|db)$/i.test(f)).sort();
if (!files.length && !sqliteFiles.length) {
  console.error(`Brak danych (*.json albo *.sqlite) w ${src}.\nWrzuć tu dane Krumeto — patrz README (sekcja „Krumeto”).`);
  process.exit(1);
}

const records = [];
for (const f of files) {
  try { for (const rec of recordsFromJson(JSON.parse(await readFile(path.join(src, f), "utf8")))) records.push(rec); }
  catch (e) { console.error(`Pominięto ${f}: ${e.message}`); process.exitCode = 1; }
}
if (sqliteFiles.length) {
  // Schemat bazy nie jest z góry znany — zapytanie SQL, które wybiera dane EN→PL, podajesz w mapping.json.
  let mapping;
  try { mapping = JSON.parse(await readFile(path.join(src, "mapping.json"), "utf8")); }
  catch {
    console.error(`Znaleziono bazę SQLite (${sqliteFiles.join(", ")}), ale brak ${path.join(src, "mapping.json")}.\n1) npm run inspect-dictionary -- ${path.join(src, sqliteFiles[0])}   (pokaże tabele i kolumny)\n2) skopiuj mapping.example.json → mapping.json i dopasuj zapytanie "query" do schematu.`);
    process.exit(1);
  }
  if (typeof mapping.query !== "string" || !mapping.query.trim()) { console.error('mapping.json musi zawierać pole "query" (SELECT zwracający kolumny word, meaning[, pos, level]).'); process.exit(1); }
  if (!/^\s*(select|with)\b/i.test(mapping.query)) { console.error('Pole "query" musi być zapytaniem SELECT/WITH.'); process.exit(1); }
  const { openSqlite, readRecords } = await import("./lib/sqlite.mjs");
  const target = mapping.file ? [mapping.file] : sqliteFiles; // mapping.file może być ścieżką bezwzględną
  for (const f of target) {
    const db = await openSqlite(path.resolve(src, f));
    try {
      const r = readRecords(db, mapping.query); console.log(`SQLite ${f}: ${r.length} wierszy z zapytania.`); for (const rec of r) records.push(rec);
      if (mapping.formsQuery) formJobs.push({ file: path.resolve(src, f), query: mapping.formsQuery });
    }
    catch (e) { console.error(`Błąd zapytania w ${f}: ${e.message}`); process.exit(1); }
    finally { db.close(); }
  }
}
const { entries, phrases, stats } = buildCompact(records);
// formy odmienione: tylko dla haseł, które mamy (oraz pierwszych słów wyrażeń — do „looked after”); wiersze czytane strumieniowo
const keepLemmas = new Set([...Object.keys(entries), ...Object.keys(phrases).map((p) => p.split(" ")[0])]);
async function* formRowStream() {
  const { openSqlite, iterateRows } = await import("./lib/sqlite.mjs");
  for (const job of formJobs) {
    const db = await openSqlite(job.file);
    try { yield* iterateRows(db, job.query); } finally { db.close(); }
  }
}
const { forms, stats: fstats } = await buildFormsAsync(formRowStream(), keepLemmas);
if (!stats.kept) { console.error("Po redukcji nie zostało żadne hasło — sprawdź format danych."); process.exit(1); }

// Informacje o źródle i licencji (CC BY-SA 4.0 wymaga wskazania autorów, licencji i zmian) — z pliku SOURCE.json obok danych.
let meta = null;
try { meta = JSON.parse(await readFile(path.join(src, "SOURCE.json"), "utf8")); }
catch { console.warn("UWAGA: brak (lub niepoprawny) data-source/krumeto/SOURCE.json — wzór w data-source/krumeto/SOURCE.example.json. Bez niego baza nie niesie informacji o źródle i licencji."); }
if (meta) meta.modifications = meta.modifications || "Zredukowano do kierunku EN→PL, pojedynczych haseł, maks. 8 znaczeń na hasło; scalono duplikaty.";

await mkdir(out, { recursive: true });
const payload = {
  format: "czytnik-krumeto-compact",
  version: 1,
  direction: "en-pl",
  builtAt: new Date().toISOString(),
  count: stats.kept,
  phraseCount: stats.phrases,
  formCount: fstats.kept,
  meta,
  entries,
  phrases,
  forms
};
await writeFile(path.join(out, "krumeto.json"), JSON.stringify(payload), "utf8");

// Dokumenty licencyjne źródła (zachowaj je razem z danymi).
const copied = await copyNotices(src, out, { useOut: true });
const size = (await stat(path.join(out, "krumeto.json"))).size;
console.log(`Odczytano rekordów: ${stats.read}. Zachowano haseł: ${stats.kept} (${(size / 1048576).toFixed(2)} MB).`);
console.log(`Linki do Wiktionary: standardowe adresy są wyliczane przez aplikację; zapisano ${stats.customUrls} adresów odmiennych z bazy${stats.rejectedUrls ? `, odrzucono ${stats.rejectedUrls} spoza wiktionary.org` : ""}.`);
console.log(fstats.read ? `Formy odmienione: zapisano ${fstats.kept} (wczytano ${fstats.read}; pominięto: cudze hasła ${fstats.skippedLemma}, identyczne z hasłem ${fstats.same}, wykluczone tagi ${fstats.excluded}, wielowyrazowe ${fstats.multiword}).${fstats.unknownTags.size ? `\n  Tagi bez podpisu (do wglądu): ${[...fstats.unknownTags].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, n]) => `${t}×${n}`).join(", ")}` : ""}` : "Formy odmienione: brak danych w źródle (aplikacja użyje reguł).");
console.log(`Wyrażenia wielowyrazowe (look after, find out…): ${stats.phrases}.${stats.phrases ? "" : " UWAGA: 0 — w źródle nie znaleziono wyrażeń z polskim tłumaczeniem albo zapytanie ich nie zwraca."}`);
console.log(`Odrzucone: bez tłumaczenia ${stats.droppedNoMeaning}, wyrażenia o niepoprawnej postaci/zbyt długie ${stats.droppedMultiword}, niepoprawne ${stats.droppedInvalid}; scalone duplikaty: ${stats.merged}.`);
console.log(copied.length ? `Skopiowano dokumenty licencyjne: ${copied.join(", ")}` : "UWAGA: w katalogu źródłowym nie znaleziono dokumentów licencyjnych (LICENSE, LICENSE-DATA.md, THIRD_PARTY_NOTICES.txt) — dodaj je ręcznie do public/dictionary/.");
