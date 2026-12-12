// Ponownie rozpoznaje schemat istniejącej bazy (bez rozpakowywania) i zapisuje data-source/krumeto/mapping.json.
// Użycie: npm run remap   — potem: npm run build-dictionary
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { openSqlite } from "./lib/sqlite.mjs";
import { detectMapping } from "./lib/automap.mjs";

const dataDir = path.resolve("data-source/krumeto"), sqlitePath = path.join(dataDir, "krumeto.sqlite");
const db = await openSqlite(sqlitePath).catch((e) => { console.error(`Nie można otworzyć ${sqlitePath}: ${e.message}\nJeśli plik skasowano: npm run setup -- <plik .sqlite.zst>`); process.exit(1); });
const m = detectMapping(db); db.close();
if (m.error) { console.error(m.error); process.exit(2); }
await writeFile(path.join(dataDir, "mapping.json"), JSON.stringify({ _uwaga: "Wygenerowane automatycznie (scripts/lib/automap.mjs).", _wykryto: m.notes, file: sqlitePath, query: m.query, formsQuery: m.formsQuery }, null, 2), "utf8");
console.log("✓ Zapisano mapping.json. Kolumna adresu Wiktionary:", m.notes.urlColumn || "(nie wykryto — aplikacja użyje adresów standardowych)");
console.log("  Częstość słów (zipf):", m.notes.zipfColumn ? `kolumna ${m.notes.zipfColumn}` : "(nie wykryto — Rozgrzewka użyje tylko poziomów CEFR)");
console.log("  Formy odmienione:", m.formsQuery ? `tabela ${m.notes.formsTable}${m.notes.formLeadTable ? ` + ${m.notes.formLeadTable}` : ""}` : "(nie wykryto tabeli forms — aplikacja użyje reguł)");
