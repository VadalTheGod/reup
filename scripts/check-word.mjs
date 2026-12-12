// Sprawdza, co baza źródłowa Krumeto wie o danym słowie (po co: wyjaśnić, czemu słowo nie ma tłumaczenia).
// Użycie: npm run check-word -- suitable things went
import path from "node:path";
import { openSqlite } from "./lib/sqlite.mjs";
import { detectMapping } from "./lib/automap.mjs";

const words = process.argv.slice(2);
if (!words.length) { console.error("Użycie: npm run check-word -- <słowo> [kolejne…]"); process.exit(1); }
const file = path.resolve(process.env.KRUMETO_SQLITE || "data-source/krumeto/krumeto.sqlite");
const db = await openSqlite(file).catch((e) => { console.error(`Nie można otworzyć ${file}: ${e.message}`); process.exit(1); });
const m = detectMapping(db);
if (m.error) { console.error(m.error); process.exit(1); }
const stmt = db.prepare(m.diagnose);
for (const w of words) {
  const rows = stmt.all(w);
  console.log(`\n== ${w}`);
  if (!rows.length) { console.log("  Brak takiego hasła (ani z żadnym tłumaczeniem) w bazie źródłowej."); continue; }
  const byLang = {};
  for (const r of rows) (byLang[r.lang] ||= []).push(r.text);
  for (const [lang, texts] of Object.entries(byLang)) console.log(`  ${String(lang).padEnd(6)} ${[...new Set(texts)].slice(0, 6).join(", ")}${texts.length > 6 ? " …" : ""}`);
  if (!Object.keys(byLang).some((l) => /^(pl|pol|polish|polski)$/i.test(l))) console.log("  → hasło istnieje, ale NIE MA polskiego tłumaczenia w źródle (nie błąd filtra).");
}
db.close();
