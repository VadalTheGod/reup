// Odczyt bazy SQLite (tylko do odczytu) przez wbudowany moduł node:sqlite (Node ≥ 22.13).
// Ładowany dynamicznie, żeby import z JSON działał także na starszym Node.
export async function openSqlite(file) {
  let mod;
  try { mod = await import("node:sqlite"); }
  catch { throw new Error("Import z SQLite wymaga Node.js ≥ 22.13 (moduł node:sqlite)."); }
  return new mod.DatabaseSync(file, { readOnly: true });
}

const q = (name) => `"${String(name).replaceAll('"', '""')}"`;

/** Opis schematu: tabele/widoki, kolumny, liczba wierszy i kilka przykładowych wierszy. */
export function inspectDb(db, sampleRows = 3) {
  const objects = db.prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  return objects.map(({ name, type }) => {
    const columns = db.prepare(`PRAGMA table_info(${q(name)})`).all().map((c) => `${c.name} ${c.type || ""}`.trim());
    let rows = null, sample = [];
    try {
      rows = db.prepare(`SELECT COUNT(*) AS n FROM ${q(name)}`).get().n;
      sample = db.prepare(`SELECT * FROM ${q(name)} LIMIT ${Number(sampleRows)}`).all();
    } catch { /* np. widok z błędem */ }
    return { name, type, columns, rows, sample };
  });
}

/** Wykonuje zapytanie z mapowania; wymagane kolumny: word, meaning; opcjonalne: pos, level. */
export function readRecords(db, query) {
  const stmt = db.prepare(query);
  const out = [];
  for (const row of stmt.iterate()) {
    if (!out.length) {
      const cols = Object.keys(row);
      if (!cols.includes("word") || !cols.includes("meaning")) throw new Error(`Zapytanie musi zwracać kolumny „word” i „meaning” (opcjonalnie „pos”, „level”); zwróciło: ${cols.join(", ")}`);
    }
    let meaning = row.meaning;
    if (typeof meaning === "string" && meaning.trimStart().startsWith("[")) { try { meaning = JSON.parse(meaning); } catch { /* zostaje tekst */ } }
    out.push({ word: row.word, meaning, partOfSpeech: row.pos ?? undefined, level: row.level ?? undefined, url: row.url ?? undefined, zipf: row.zipf ?? undefined });
  }
  return out;
}

/** Wiersze z zapytania o formy (kolumny: form, lemma, tags; opcjonalnie pos). Iterator — baza ma ~1 mln wierszy. */
export function* iterateRows(db, query) {
  const stmt = db.prepare(query);
  let first = true;
  for (const row of stmt.iterate()) {
    if (first) {
      first = false;
      const cols = Object.keys(row);
      if (!cols.includes("form") || !cols.includes("lemma")) throw new Error(`Zapytanie o formy musi zwracać kolumny „form” i „lemma” (opcjonalnie „tags”); zwróciło: ${cols.join(", ")}`);
    }
    yield row;
  }
}
