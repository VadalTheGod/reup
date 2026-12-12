// Analiza słownictwa książki EPUB względem słownika REUP — LOKALNIE (książka nie opuszcza komputera).
// Użycie: npm run analyze-book -- książka.epub [--min 2] [--batch 200] [--out katalog] [--no-context] [--ctx 140] [--dict public/dictionary]
// Wynik (domyślnie data-source/analysis/<nazwa-książki>/): report.txt, missing-1.json … (paczki do tłumaczenia), rare.json, names.txt
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { readEpub } from "./lib/epub-text.mjs";
import { analyzeText, toBatches } from "./lib/book-analysis.mjs";
import { createDictionary } from "../src/dictionary.js";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const file = argv.find((a, i) => !a.startsWith("--") && !["--min", "--batch", "--out", "--ctx", "--dict"].includes(argv[i - 1]));
if (!file) { console.error("Użycie: npm run analyze-book -- książka.epub [--min 2] [--batch 200] [--out katalog] [--no-context]"); process.exit(1); }
const min = Number(opt("min", 2)), batchSize = Number(opt("batch", 200)), ctxLen = Number(opt("ctx", 140));
const dictDir = path.resolve(opt("dict", "public/dictionary"));
const slug = path.basename(file).replace(/\.epub$/i, "").normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "ksiazka";
const outDir = path.resolve(opt("out", path.join("data-source/analysis", slug)));

let epub;
try { epub = await readEpub(await readFile(file)); }
catch (e) { console.error(`Nie udało się odczytać ${file}: ${e.message}${/jszip/i.test(e.message) ? "\nUruchom najpierw: npm install" : ""}`); process.exit(1); }

const dict = createDictionary({
  baseUrl: `${pathToFileURL(dictDir).href}/`,
  fetchFn: async (url) => { try { return new Response(await readFile(fileURLToPath(url)), { status: 200 }); } catch { return new Response("", { status: 404 }); } }
});
await dict.load();
if (dict.state.krumeto.status !== "ready") console.warn(`UWAGA: brak słownika Krumeto w ${dictDir} — „brakujące” będzie prawie wszystko. Najpierw: npm run build-dictionary`);
if (!dict.state.krumeto.forms) console.warn("UWAGA: słownik nie ma form odmienionych — wiele odmienionych słów trafi na listę jako brakujące. Zalecane: npm run remap && npm run build-dictionary");

const r = analyzeText(epub.chapters, {
  isCovered: (w) => dict.lookup(w).hits.length > 0,
  describeBase: (w) => dict.lookup(w).hits[0]?.translations?.slice(0, 3) ?? [],
  minCount: min, ctxLen, includeContext: !flag("no-context")
});
const book = { title: epub.title, author: epub.author };
const batches = toBatches(r.words, batchSize, book);

await mkdir(outDir, { recursive: true });
for (const b of batches) await writeFile(path.join(outDir, `missing-${b.batch}.json`), JSON.stringify(b, null, 1), "utf8");
if (r.rare.length) await writeFile(path.join(outDir, "rare.json"), JSON.stringify({ format: "reup-missing-words", book, note: `słowa występujące rzadziej niż ${min} razy`, words: r.rare }, null, 1), "utf8");
await writeFile(path.join(outDir, "names.txt"), r.names.map((n) => `${n.word}\t${n.count}`).join("\n") + "\n", "utf8");

const s = r.stats;
const report = [
  `Książka: ${epub.title || path.basename(file)}${epub.author ? ` — ${epub.author}` : ""}`,
  `Rozdziałów: ${epub.chapters.length}; słów w tekście: ${s.tokens.toLocaleString("pl-PL")}; różnych słów: ${s.types.toLocaleString("pl-PL")}`,
  `Pokrycie słownikiem: ${s.coveragePct}% słów w tekście (${s.typeCoveragePct}% różnych słów)`,
  `Brakujące do tłumaczenia (≥ ${min} wystąpienia): ${s.words}; rzadsze: ${s.rare}; pominięte imiona/nazwy własne: ${s.nameTypes}`,
  `Paczek do tłumaczenia (po ${batchSize}): ${batches.length}`,
  "", "Najczęstsze brakujące:", ...r.words.slice(0, 25).map((w) => `  ${String(w.count).padStart(4)}×  ${w.root}${Object.keys(w.forms).length > 1 ? `  (${Object.keys(w.forms).join(", ")})` : ""}${w.knownBase ? `   ← forma znanego hasła „${w.knownBase.word}”` : ""}`),
  "", `Pliki w: ${outDir}`
].join("\n");
await writeFile(path.join(outDir, "report.txt"), report + "\n", "utf8");
console.log(report);
