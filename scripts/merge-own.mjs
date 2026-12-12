// Dopisuje paczkę uzupełnień (tłumaczeń) do bazy własnej public/dictionary/own.json.
// Użycie: npm run merge-own -- paczka.json [--own public/dictionary/own.json] [--dict public/dictionary] [--dry-run]
// Format paczki: { "entries": [ { "word": "scribble", "translations": ["bazgrać"], "pos": ["verb"], "forms": [{ "form": "scribbled", "code": "past" }] } ] }
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { createDictionary } from "../src/dictionary.js";
import { mergeBatch } from "./lib/merge-own.mjs";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const file = argv.find((a, i) => !a.startsWith("--") && !["--own", "--dict"].includes(argv[i - 1]));
if (!file) { console.error("Użycie: npm run merge-own -- paczka.json [--dry-run]"); process.exit(1); }
const ownPath = path.resolve(opt("own", "public/dictionary/own.json")), dictDir = path.resolve(opt("dict", "public/dictionary"));

let batchJson;
try { batchJson = JSON.parse(await readFile(file, "utf8")); } catch (e) { console.error(`Nie można wczytać ${file}: ${e.message}`); process.exit(1); }
const batch = Array.isArray(batchJson) ? batchJson : batchJson?.entries;
if (!Array.isArray(batch)) { console.error('Plik musi być tablicą wpisów albo obiektem { "entries": [...] }.'); process.exit(1); }

let own;
try { own = JSON.parse(await readFile(ownPath, "utf8")); } catch (e) { console.error(`Nie można wczytać bazy własnej ${ownPath}: ${e.message}`); process.exit(1); }
if (!Array.isArray(own?.entries)) { console.error("Baza własna ma nieznany format (brak tablicy entries)."); process.exit(1); }

// wiedza o Krumeto: słownik BEZ bazy własnej (own.json traktujemy jako brak)
const krumeto = createDictionary({
  baseUrl: `${pathToFileURL(dictDir).href}/`,
  fetchFn: async (url) => { if (url.endsWith("/own.json")) return new Response("", { status: 404 }); try { return new Response(await readFile(fileURLToPath(url)), { status: 200 }); } catch { return new Response("", { status: 404 }); } }
});
await krumeto.load();
if (krumeto.state.krumeto.status !== "ready") { console.error(`Brak słownika Krumeto w ${dictDir} — nie da się sprawdzić, czego Krumeto już nie zawiera. Najpierw: npm run build-dictionary`); process.exit(1); }

const { entries, report } = mergeBatch(own.entries, batch, (w) => krumeto.lookup(w).hits.length > 0 || krumeto.lookupPhraseText(w).length > 0);
const line = (label, list) => list.length && console.log(`${label}: ${list.length}${list.length <= 12 ? ` — ${list.join(", ")}` : ` — ${list.slice(0, 12).join(", ")}, …`}`);
console.log(`Paczka: ${batch.length} wpisów.`);
line("Dodane", report.added); line("Zaktualizowane", report.updated); line("Bez zmian", report.unchanged);
if (report.skipped.length) { console.log(`Pominięte: ${report.skipped.length}`); for (const s of report.skipped.slice(0, 15)) console.log(`  ${s.word}: ${s.reason}`); }
if (report.formsDropped.length) { console.log(`Pominięte formy (nie zasłaniamy Krumeto): ${report.formsDropped.length}`); for (const f of report.formsDropped.slice(0, 10)) console.log(`  ${f}`); }
if (report.invalid.length) { console.log(`Niepoprawne wpisy: ${report.invalid.length}`); for (const f of report.invalid.slice(0, 10)) console.log(`  ${f}`); }

if (flag("dry-run")) { console.log("\n[dry-run] nic nie zapisano."); process.exit(0); }
if (!report.added.length && !report.updated.length) { console.log("\nNic do zapisania."); process.exit(0); }
const backupDir = path.resolve("data-source/backups");
await mkdir(backupDir, { recursive: true });
const backup = path.join(backupDir, `own-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
await copyFile(ownPath, backup);
await writeFile(ownPath, JSON.stringify({ ...own, entries }, null, 1) + "\n", "utf8");
console.log(`\nZapisano ${ownPath} (${entries.length} wpisów, w tym ${entries.filter((e) => e.auto).length} automatycznych). Kopia poprzedniej wersji: ${backup}`);
