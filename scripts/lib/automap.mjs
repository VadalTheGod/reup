// Próba automatycznego ustalenia zapytania EN→PL na podstawie nazw tabel/kolumn.
// Nie zgaduje „na ślepo”: wymaga rozpoznania tabel haseł i tłumaczeń oraz wartości kodu języka polskiego
// w danych; w razie wątpliwości zwraca { error } i skrypt kończy się raportem schematu.
const q = (n) => `"${String(n).replaceAll('"', '""')}"`;
const lit = (v) => `'${String(v).replaceAll("'", "''")}'`;

function schemaOf(db) {
  const out = {};
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%'").all())
    out[name] = db.prepare(`PRAGMA table_info(${q(name)})`).all().map((c) => c.name);
  return out;
}
const findTable = (schema, re) => Object.keys(schema).find((n) => re.test(n));
const pick = (cols, names) => names.map((n) => cols.find((c) => c.toLowerCase() === n)).find(Boolean);
const distinct = (db, table, col) => db.prepare(`SELECT DISTINCT ${q(col)} AS v FROM ${q(table)} WHERE ${q(col)} IS NOT NULL LIMIT 500`).all().map((r) => String(r.v));

export function detectMapping(db) {
  const schema = schemaOf(db);
  const trT = findTable(schema, /^translations?$/i), enT = findTable(schema, /^(entries|entry|lemmas?|words?)$/i), seT = findTable(schema, /^senses?$/i);
  if (!trT || !enT) return { error: `Nie rozpoznano tabel haseł i tłumaczeń (znalezione tabele: ${Object.keys(schema).join(", ")}).` };

  const tr = schema[trT], en = schema[enT], se = seT ? schema[seT] : [];
  const trLang = pick(tr, ["lang", "lang_code", "language", "target_lang", "to_lang", "tgt_lang", "dst_lang"]);
  const trText = pick(tr, ["text", "translation", "word", "value", "target", "tgt", "form"]);
  const enWord = pick(en, ["lemma", "word", "headword", "title", "term"]);
  const enPos = pick(en, ["pos", "part_of_speech"]);
  const enLevel = pick(en, ["cefr", "cefr_level", "level"]);
  const enLang = pick(en, ["lang", "lang_code", "language"]);
  const enZipf = pick(en, ["zipf"]);
  const enUrl = pick(en, ["wiki_url", "wikiurl", "wiktionary_url", "wikt_url", "url", "source_url"]);
  if (!trLang || !trText) return { error: `Tabela ${trT}: nie rozpoznano kolumn języka i tekstu (kolumny: ${tr.join(", ")}).` };
  if (!enWord || !en.includes("id")) return { error: `Tabela ${enT}: nie rozpoznano kolumny hasła lub „id” (kolumny: ${en.join(", ")}).` };

  let from, orderBy;
  if (tr.includes("sense_id") && seT && se.includes("id") && se.includes("entry_id")) {
    from = `${q(trT)} t JOIN ${q(seT)} s ON s.id = t.sense_id JOIN ${q(enT)} e ON e.id = s.entry_id`;
    orderBy = `e.id, s.id, ${tr.includes("id") ? "t.id" : "t.rowid"}`;
  } else if (tr.includes("entry_id")) {
    from = `${q(trT)} t JOIN ${q(enT)} e ON e.id = t.entry_id`;
    orderBy = `e.id, ${tr.includes("id") ? "t.id" : "t.rowid"}`;
  } else return { error: `Tabela ${trT}: brak powiązania z hasłami (oczekiwano kolumn sense_id lub entry_id; są: ${tr.join(", ")}).` };

  const plVals = distinct(db, trT, trLang).filter((v) => /^(pl|pol|polish|polski)$/i.test(v.trim()));
  if (!plVals.length) return { error: `W ${trT}.${trLang} nie ma wartości oznaczającej język polski (np. „pl”). Przykładowe wartości: ${distinct(db, trT, trLang).slice(0, 15).join(", ")}` };
  const where = [`t.${q(trLang)} IN (${plVals.map(lit).join(", ")})`, `t.${q(trText)} IS NOT NULL`];
  if (enLang) {
    const enVals = distinct(db, enT, enLang).filter((v) => /^(en|eng|english)$/i.test(v.trim()));
    if (!enVals.length) return { error: `W ${enT}.${enLang} nie ma wartości oznaczającej angielski. Przykładowe wartości: ${distinct(db, enT, enLang).slice(0, 15).join(", ")}` };
    where.push(`e.${q(enLang)} IN (${enVals.map(lit).join(", ")})`);
  }
  const query = `SELECT e.${q(enWord)} AS word, t.${q(trText)} AS meaning, ${enPos ? `e.${q(enPos)}` : "NULL"} AS pos, ${enLevel ? `e.${q(enLevel)}` : "NULL"} AS level, ${enUrl ? `e.${q(enUrl)}` : "NULL"} AS url, ${enZipf ? `e.${q(enZipf)}` : "NULL"} AS zipf FROM ${from} WHERE ${where.join(" AND ")} ORDER BY ${orderBy}`;
  const diagnose = `SELECT e.${q(enWord)} AS word, ${enLang ? `e.${q(enLang)}` : "NULL"} AS entry_lang, t.${q(trLang)} AS lang, t.${q(trText)} AS text FROM ${from} WHERE lower(e.${q(enWord)}) = lower(?)`;
  // Formy odmienione: tabela forms (entry_id, form, tags) [+ form_lead: hasła będące zarazem formami innych haseł]
  const formsT = findTable(schema, /^forms$/i), leadT = findTable(schema, /^form_lead$/i);
  let formsQuery = null;
  if (formsT && ["entry_id", "form"].every((c) => schema[formsT].includes(c))) {
    const tagCol = schema[formsT].includes("tags") ? `f.${q("tags")}` : "NULL";
    const langWhere = enLang ? ` WHERE e.${q(enLang)} IN (${distinct(db, enT, enLang).filter((v) => /^(en|eng|english)$/i.test(v.trim())).map(lit).join(", ") || "''"})` : "";
    formsQuery = `SELECT f.${q("form")} AS form, e.${q(enWord)} AS lemma, ${tagCol} AS tags FROM ${q(formsT)} f JOIN ${q(enT)} e ON e.id = f.entry_id${langWhere}`;
    if (leadT && ["entry_id", "base"].every((c) => schema[leadT].includes(c))) {
      const leadTags = schema[leadT].includes("tags") ? `l.${q("tags")}` : "NULL";
      formsQuery += ` UNION ALL SELECT e.${q(enWord)} AS form, l.${q("base")} AS lemma, ${leadTags} AS tags FROM ${q(leadT)} l JOIN ${q(enT)} e ON e.id = l.entry_id${langWhere}`;
    }
  }
  return { query, formsQuery, diagnose, notes: { translationsTable: trT, entriesTable: enT, sensesTable: seT || null, polishValues: plVals, wordColumn: enWord, posColumn: enPos || null, levelColumn: enLevel || null, urlColumn: enUrl || null, zipfColumn: enZipf || null, formsTable: formsT || null, formLeadTable: leadT || null } };
}
