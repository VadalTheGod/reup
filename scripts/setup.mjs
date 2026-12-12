// Jedno polecenie: przygotowuje bazę Krumeto z pobranego pliku i uruchamia czytnik.
//   npm run setup -- <ścieżka do krumeto-data-….sqlite.zst | .sqlite> [--prod] [--no-start]
// Kroki: instalacja zależności → rozpakowanie → rozpoznanie schematu → budowa public/dictionary/krumeto.json → start.
import { mkdir, writeFile, readFile, copyFile, stat, access } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { toSqlite } from "./lib/zst.mjs";
import { openSqlite, inspectDb } from "./lib/sqlite.mjs";
import { detectMapping } from "./lib/automap.mjs";
import { copyNotices, findNotice } from "./lib/notices.mjs";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const input = argv.find((a, i) => !a.startsWith("--") && !["--data-dir", "--out"].includes(argv[i - 1]));
const dataDir = path.resolve(opt("data-dir", "data-source/krumeto"));
const outDir = path.resolve(opt("out", "public/dictionary"));
const die = (msg, code = 1) => { console.error(`\n✗ ${msg}`); process.exit(code); };
const run = (cmd, args, extra = {}) => spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32", ...extra });

if (!input) die("Podaj ścieżkę do pobranego pliku, np.:\n  npm run setup -- ~/Downloads/krumeto-data-2026-10-25.sqlite.zst");
await access(input).catch(() => die(`Nie znaleziono pliku: ${input}`));
const [maj, min] = process.versions.node.split(".").map(Number);
if (maj < 22 || (maj === 22 && min < 13)) die(`Import SQLite wymaga Node.js ≥ 22.13 (masz ${process.versions.node}).`);

// 1. zależności
if (!flag("no-install")) {
  try { await access("node_modules"); console.log("✓ Zależności npm już zainstalowane."); }
  catch { console.log("→ npm install …"); if (run("npm", ["install"]).status !== 0) die("npm install nie powiódł się (potrzebny internet)."); }
}

// 2. dane źródłowe
await mkdir(dataDir, { recursive: true });
const sqlitePath = path.join(dataDir, "krumeto.sqlite");
console.log(`→ Przygotowuję bazę z ${input} (duży plik — to może potrwać)…`);
const how = await toSqlite(input, sqlitePath).catch((e) => die(e.message));
const hash = createHash("sha256");
for await (const chunk of createReadStream(input)) hash.update(chunk);
console.log(`✓ Gotowe (${how}), ${((await stat(sqlitePath)).size / 1048576).toFixed(0)} MB. SHA-256 pobranego pliku: ${hash.digest("hex")}\n  (porównaj z sumą kontrolną obok pliku na krumeto.com/data)`);

// dokumenty licencyjne leżące obok pobranego pliku (wymagane do zachowania)
const inDir = path.dirname(path.resolve(input));
for (const f of await copyNotices(inDir, dataDir)) console.log(`✓ Skopiowano ${f} (z katalogu pobranego pliku)`);
const have = async (f) => access(path.join(dataDir, f)).then(() => true, () => false);
const haveNotice = async (name) => !!(await findNotice(dataDir, name));
if (!(await haveNotice("LICENSE-DATA.md")) || !(await haveNotice("THIRD_PARTY_NOTICES.txt")))
  console.warn("! Brakuje LICENSE-DATA.md i/lub THIRD_PARTY_NOTICES.txt (nazwa może być też third-party-notices.txt). Wrzuć je do " + dataDir + " (Krumeto wymaga dołączania ich do każdej kopii danych), po czym uruchom npm run build-dictionary.");

// 3. informacje o źródle (wg strony https://krumeto.com/data)
const sourcePath = path.join(dataDir, "SOURCE.json");
if (!(await have("SOURCE.json"))) {
  await writeFile(sourcePath, JSON.stringify({
    name: "Krumeto (krumeto.com/data)", url: "https://krumeto.com/data", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    attribution: "Data from Krumeto (CC BY-SA 4.0), compiled from Wiktionary, Tatoeba, Open English WordNet, CEFR-J/Octanove, Wikipedia and Google Books Ngram word counts, wordfreq and CMUdict.",
    file: path.basename(input), retrieved: new Date().toISOString().slice(0, 10)
  }, null, 2), "utf8");
  console.log("✓ Zapisano SOURCE.json");
}

// 4. schemat → zapytanie EN→PL
const mappingPath = path.join(dataDir, "mapping.json");
if (!(await have("mapping.json")) || flag("remap")) {
  const db = await openSqlite(sqlitePath);
  let result;
  try { result = detectMapping(db); }
  catch (e) { result = { error: `Błąd odczytu schematu: ${e.message}` }; }
  if (result.error) {
    const lines = [`Automatyczne rozpoznanie schematu nie powiodło się: ${result.error}`, "", "SCHEMAT BAZY:"];
    for (const t of inspectDb(db)) { lines.push(`\n## ${t.type} ${t.name} (${t.rows ?? "?"} wierszy)`, `kolumny: ${t.columns.join(", ")}`, ...t.sample.map((r) => "  " + JSON.stringify(r).slice(0, 300))); }
    const report = path.join(dataDir, "schema-report.txt");
    await writeFile(report, lines.join("\n"), "utf8");
    db.close();
    die(`${result.error}\n\nZapisałem opis schematu do:\n  ${report}\nPrześlij ten plik (jest mały, to tylko nazwy tabel/kolumn i kilka wierszy) — dopasuję mapping.json. Nic nie zostało zbudowane.`, 2);
  }
  db.close();
  await writeFile(mappingPath, JSON.stringify({ _uwaga: "Wygenerowane automatycznie (scripts/lib/automap.mjs). Sprawdź i w razie potrzeby popraw zapytanie.", _wykryto: result.notes, file: sqlitePath, query: result.query, formsQuery: result.formsQuery }, null, 2), "utf8");
  console.log(`✓ Rozpoznano schemat (${result.notes.entriesTable} ← ${result.notes.sensesTable ? result.notes.sensesTable + " ← " : ""}${result.notes.translationsTable}); zapytanie zapisane w mapping.json`);
} else console.log("✓ Używam istniejącego mapping.json (--remap wymusza ponowne rozpoznanie).");

// 5. budowa słownika
console.log("→ Buduję public/dictionary/krumeto.json …");
if (run(process.execPath, ["--no-warnings", "scripts/build-dictionary.mjs", "--src", dataDir, "--out", outDir]).status !== 0) die("Budowa słownika nie powiodła się (komunikat powyżej).");
const built = JSON.parse(await readFile(path.join(outDir, "krumeto.json"), "utf8"));
const sample = ["the", "book", "enter", "run"].filter((w) => built.entries[w]).map((w) => `  ${w} → ${built.entries[w].m.slice(0, 3).join(", ")}`);
console.log(`\n✓ Słownik: ${built.count.toLocaleString("pl-PL")} haseł.${sample.length ? "\nPróbka (sprawdź, czy tłumaczenia wyglądają sensownie):\n" + sample.join("\n") : ""}`);
if (built.count < 500) console.warn("! Podejrzanie mało haseł — sprawdź mapping.json / schema-report.");

// 6. start
if (flag("no-start")) { console.log("\nGotowe. Uruchom: npm run dev   (albo: npm run build && npm run preview — tryb offline)"); process.exit(0); }
if (flag("prod")) {
  console.log("\n→ Build produkcyjny i serwer podglądu (http://localhost:4173 — otwórz raz z internetem, potem działa offline)…");
  if (run("npm", ["run", "build"]).status !== 0) die("npm run build nie powiódł się.");
  run("npm", ["run", "preview"]);
} else {
  console.log("\n→ Uruchamiam czytnik: http://localhost:5173 (Ctrl+C kończy)…");
  run("npm", ["run", "dev"]);
}
