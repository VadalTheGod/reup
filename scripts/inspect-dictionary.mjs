// Wypisuje schemat bazy SQLite (tabele, kolumny, liczby wierszy, przykładowe wiersze).
// Użycie: npm run inspect-dictionary -- <plik.sqlite>
import { openSqlite, inspectDb } from "./lib/sqlite.mjs";

const file = process.argv[2];
if (!file) { console.error("Użycie: npm run inspect-dictionary -- <plik.sqlite>"); process.exit(1); }
const db = await openSqlite(file);
for (const t of inspectDb(db)) {
  console.log(`\n## ${t.type} ${t.name}  (${t.rows ?? "?"} wierszy)\nkolumny: ${t.columns.join(", ")}`);
  for (const r of t.sample) console.log("  ", JSON.stringify(r).slice(0, 300));
}
db.close();
