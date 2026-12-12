// Budowanie małych EPUB-ów i słownika testowego do testów analizy książek.
import { zipStored } from "./make-epub.mjs";

export function epubFromChapters(chapters, { title = "Test Book", author = "A. Author", extraOpf = "" } = {}) {
  const items = chapters.map((c, i) => `<item id="c${i}" href="text/${c.file ?? `c${i}.xhtml`}" media-type="application/xhtml+xml"/>`).join("");
  const order = chapters.map((c, i) => c.spineIndex ?? i);
  const spine = chapters.map((_, i) => ({ i, o: order[i] })).sort((a, b) => a.o - b.o).map((x) => `<itemref idref="c${x.i}"/>`).join("");
  const opf = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator></metadata><manifest>${items}<item id="css" href="style.css" media-type="text/css"/>${extraOpf}</manifest><spine>${spine}</spine></package>`;
  return zipStored([
    ["mimetype", "application/epub+zip"],
    ["META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`],
    ["OEBPS/content.opf", opf],
    ["OEBPS/style.css", "p{}"],
    ...chapters.map((c, i) => [`OEBPS/text/${c.file ?? `c${i}.xhtml`}`, `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>.a{}</style></head><body>${c.html}</body></html>`])
  ]);
}

/** Słownik testowy (krumeto.json + own.json) — „zna” podstawowe słowa i kilka form. */
export function testDictionaryFiles() {
  const E = (m, p) => ({ m: [m], p: [p] });
  const entries = { house: E("dom", "noun"), walk: E("iść", "verb"), quiet: E("cichy", "adj"), note: E("notatka", "noun"), dog: E("pies", "noun"), home: E("dom", "noun"), and: E("i", "conj"), to: E("do", "prep"), a: E("pewien", "det"), was: E("był", "verb"), she: E("ona", "pron"), again: E("znowu", "adv"), the: E("ten", "det"), met: E("spotkał", "verb"), then: E("wtedy", "adv"), her: E("jej", "pron") };
  return { "krumeto.json": JSON.stringify({ format: "x", entries, forms: { walked: "walk|past", walks: "walk|3sg" } }), "own.json": JSON.stringify({ entries: [{ word: "dog", translations: ["pies"] }] }) };
}
