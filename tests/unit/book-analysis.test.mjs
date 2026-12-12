import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, mkdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildSampleEpub } from "../helpers/make-epub.mjs";
import { epubFromChapters, testDictionaryFiles } from "../helpers/book-fixture.mjs";
import { splitSentences, windowAround, analyzeText, toBatches } from "../../scripts/lib/book-analysis.mjs";

const hasZip = await import("jszip").then(() => true, () => false);
const epubText = hasZip ? await import("../../scripts/lib/epub-text.mjs") : null;
const run = (args) => new Promise((resolve) => execFile(process.execPath, args, { encoding: "utf8", timeout: 30000 }, (err, stdout, stderr) => resolve({ status: err ? (err.code ?? 1) : 0, stdout, stderr })));

test("splitSentences / windowAround: podział na zdania i wycinek z wielokropkami", () => {
  assert.deepEqual(splitSentences("One two. Three? Four!\nFive “six.” Seven"), ["One two.", "Three?", "Four!", "Five “six.”", "Seven"]);
  assert.equal(windowAround("short", 0, 50), "short");
  const long = "a".repeat(30) + " TARGET " + "b".repeat(30);
  const w = windowAround(long, 31, 20); assert.ok(w.includes("TARGET") && w.startsWith("…") && w.endsWith("…") && w.length <= 24, w);
});

const covered = new Set(["the", "a", "she", "walk", "walked", "and", "to", "was", "met", "then", "house", "again"]);
const TEXT = [
  "She met Alice. Then Bob's dog barked. Alice walked to the house.",
  "She scribbled a note and scribbled again. She was scribbling. The gloomy house was gloomy. The gloomy house was gloomy.",
  "I walked home. CHAPTER TWO. Once upon a time, she saw the zephyr. Zephyr was kind."
].join("\n");
const run1 = (opts = {}) => analyzeText([{ text: TEXT }], { isCovered: (w) => covered.has(w), ...opts });

test("analyzeText: statystyki pokrycia, imiona własne pominięte, słowo funkcyjne „I” zostaje do tłumaczenia", () => {
  const r = run1();
  const names = r.names.map((n) => n.word);
  assert.ok(names.includes("alice") && names.includes("bob's"), names.join(","));
  assert.ok(!names.includes("i"), "„I” to nie imię");
  assert.ok(r.words.some((w) => w.root === "i") || r.rare.some((w) => w.root === "i"));
  assert.ok(!r.words.some((w) => w.root === "once"), "„Once” tylko na początku zdania — słowo, ale poniżej progu (1 wystąpienie)");
  assert.ok(r.rare.some((w) => w.root === "once"));
  assert.ok(r.stats.coveragePct > 0 && r.stats.coveragePct < 100); assert.equal(r.stats.tokens > 30, true);
  assert.equal(r.stats.nameTypes, names.length);
});
test("analyzeText: formy jednego słowa grupowane (scribbled/scribbling), nawet gdy formy podstawowej nie ma w tekście", () => {
  const r = run1(); const g = r.words.find((w) => "scribbled" in w.forms);
  assert.deepEqual(Object.keys(g.forms).sort(), ["scribbled", "scribbling"]); assert.equal(g.count, 3); assert.equal(g.forms.scribbled, 2);
  assert.ok(g.baseGuesses.includes("scribble"), g.baseGuesses.join());
  assert.equal(r.words.find((w) => w.root === "gloomy").count, 4);
});
test("analyzeText: próg powtórzeń dzieli na words / rare; sortowanie malejąco wg liczby", () => {
  const r1 = run1({ minCount: 1 }), r2 = run1({ minCount: 3 });
  assert.equal(r1.rare.length, 0); assert.ok(r2.rare.length > 0);
  assert.deepEqual(r2.words.map((w) => w.count), [...r2.words.map((w) => w.count)].sort((a, b) => b - a));
  assert.ok(r2.words.every((w) => w.count >= 3));
});
test("analyzeText: przykład ze zdania (przycięty), opcja bez kontekstu; WIELKIE LITERY nie liczą się jako imiona", () => {
  const r = run1({ ctxLen: 30 });
  const g = r.words.find((w) => w.root === "gloomy"); assert.ok(g.sentence.includes("gloomy") && g.sentence.length <= 34, g.sentence);
  assert.equal(run1({ includeContext: false }).words.find((w) => w.root === "gloomy").sentence, "");
  assert.ok(![...run1().names].some((n) => n.word === "chapter" || n.word === "two"));
});
test("analyzeText: forma znanego hasła (knownBase) dostaje tłumaczenia znanej podstawy", () => {
  const r2 = analyzeText([{ text: "They are walking home. They kept walking." }], { isCovered: (w) => ["they", "are", "home", "walk", "kept"].includes(w), describeBase: (w) => (w === "walk" ? ["iść"] : []), minCount: 1 });
  assert.deepEqual(r2.words[0].knownBase, { word: "walk", translations: ["iść"] });
  assert.equal(r2.words[0].count, 2);
});
test("toBatches: paczki po N, numeracja id ciągła, podstawy i przykłady w formacie dla tłumacza", () => {
  const words = Array.from({ length: 5 }, (_, i) => ({ root: `w${i}`, forms: { [`w${i}`]: 5 - i }, count: 5 - i, baseGuesses: i === 0 ? ["x"] : [], sentence: i === 1 ? "A sentence." : "" }));
  const b = toBatches(words, 2, { title: "T" });
  assert.deepEqual(b.map((x) => [x.batch, x.of, x.words.length]), [[1, 3, 2], [2, 3, 2], [3, 3, 1]]);
  assert.deepEqual(b.flatMap((x) => x.words.map((w) => w.id)), [1, 2, 3, 4, 5]);
  assert.deepEqual(b[0].words[0].baseGuesses, ["x"]); assert.equal(b[0].words[1].sentence, "A sentence."); assert.equal("sentence" in b[0].words[0], false);
  assert.deepEqual(toBatches([], 10, {}), []);
});

test("readEpub: tytuł, autor, kolejność wg spine (nie wg manifestu), dekodowanie encji, bez skryptów i stylów", { skip: !hasZip }, async () => {
  const buf = epubFromChapters([
    { html: "<p>Second &amp; last &mdash; “done”&nbsp;now &#233;&#x41;.</p><script>var secret=1;</script>", spineIndex: 1 },
    { html: "<h1>First</h1><p>Hello<br/>world</p><div>Tail</div>", spineIndex: 0 }
  ], { title: "A &amp; B", author: "Jan Kowalski" });
  const b = await epubText.readEpub(buf);
  assert.equal(b.title, "A & B"); assert.equal(b.author, "Jan Kowalski");
  assert.deepEqual(b.chapters.map((c) => c.text.split("\n")[0]), ["First", "Second & last — “done” now éA."]);
  assert.equal(b.chapters[0].text, "First\nHello\nworld\nTail"); assert.ok(!b.chapters.some((c) => /secret|\.a\{/.test(c.text)));
});
test("readEpub: czytelne błędy dla pliku, który nie jest EPUB-em; odczyt przykładowego EPUB aplikacji (regresja: <rootfiles>)", { skip: !hasZip }, async () => {
  await assert.rejects(() => epubText.readEpub(Buffer.from("to nie jest zip")), /./);
  const sample = await epubText.readEpub(buildSampleEpub({ title: "Sample Book" }));
  assert.equal(sample.title, "Sample Book"); assert.equal(sample.chapters.length, 3); assert.match(sample.chapters[0].text, /entered the room quietly/);
});

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), "ab-")), dictDir = path.join(dir, "dict"), out = path.join(dir, "out");
  await mkdir(dictDir);
  for (const [f, c] of Object.entries(testDictionaryFiles())) await writeFile(path.join(dictDir, f), c);
  const book = path.join(dir, "Moja Książka!.epub");
  await writeFile(book, epubFromChapters([{ html: TEXT.split("\n").map((l) => `<p>${l}</p>`).join("") }], { title: "Moja Książka", author: "X" }));
  return { dir, dictDir, out, book };
}
test("analyze-book (CLI): raport, paczki, rzadkie, imiona; książka nie jest zmieniana", { skip: !hasZip }, async () => {
  const { dictDir, out, book } = await setup();
  const before = await readFile(book);
  const r = await run(["scripts/analyze-book.mjs", book, "--dict", dictDir, "--out", out, "--min", "2", "--batch", "2"]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Książka: Moja Książka — X/); assert.match(r.stdout, /Pokrycie słownikiem: \d+(\.\d+)?%/); assert.match(r.stdout, /Paczek do tłumaczenia \(po 2\): \d/);
  const files = (await readdir(out)).sort();
  assert.ok(files.includes("report.txt") && files.includes("names.txt") && files.includes("rare.json") && files.includes("missing-1.json"), files.join());
  const m1 = JSON.parse(await readFile(path.join(out, "missing-1.json"), "utf8"));
  assert.equal(m1.format, "reup-missing-words"); assert.equal(m1.book.title, "Moja Książka"); assert.ok(m1.words.length <= 2 && m1.words[0].id === 1);
  assert.match(await readFile(path.join(out, "names.txt"), "utf8"), /alice\t\d/);
  assert.deepEqual(await readFile(book), before);
  const nc = await run(["scripts/analyze-book.mjs", book, "--dict", dictDir, "--out", path.join(out, "nc"), "--no-context"]);
  assert.equal(nc.status, 0); assert.doesNotMatch(await readFile(path.join(out, "nc", "missing-1.json"), "utf8"), /"sentence"/);
});
test("analyze-book (CLI): słowa dodane do bazy własnej przestają być „brakujące”; błędy: brak pliku i nie-EPUB", { skip: !hasZip }, async () => {
  const { dictDir, out, book, dir } = await setup();
  await run(["scripts/analyze-book.mjs", book, "--dict", dictDir, "--out", out, "--min", "1"]);
  const first = JSON.parse(await readFile(path.join(out, "missing-1.json"), "utf8"));
  assert.ok(first.words.some((w) => "gloomy" in w.forms));
  await writeFile(path.join(dictDir, "own.json"), JSON.stringify({ entries: [{ word: "gloomy", translations: ["ponury"], auto: true }] }));
  await run(["scripts/analyze-book.mjs", book, "--dict", dictDir, "--out", out, "--min", "1"]);
  assert.ok(!JSON.parse(await readFile(path.join(out, "missing-1.json"), "utf8")).words.some((w) => "gloomy" in w.forms));
  assert.notEqual((await run(["scripts/analyze-book.mjs", path.join(dir, "nie-ma.epub"), "--dict", dictDir])).status, 0);
  await writeFile(path.join(dir, "zly.epub"), "nie zip"); assert.notEqual((await run(["scripts/analyze-book.mjs", path.join(dir, "zly.epub"), "--dict", dictDir])).status, 0);
});
