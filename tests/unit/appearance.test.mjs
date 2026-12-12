import test from "node:test";
import assert from "node:assert/strict";
import { THEMES, FONTS, LINE_HEIGHTS, MARGINS, DEFAULT_APPEARANCE, THEME_COLORS, normalizeAppearance, clampSize, resolveTheme, readerCss } from "../../src/appearance.js";
import { flattenToc, currentTocIndex, makeSpineIndexOf, baseName } from "../../src/toc.js";

test("normalizeAppearance: domyślne, poprawne wartości zachowane, nieznane odrzucone", () => {
  assert.deepEqual(normalizeAppearance(undefined), DEFAULT_APPEARANCE);
  assert.deepEqual(normalizeAppearance({ theme: "black", font: "sans", lineHeight: "loose", margin: "wide", size: 120 }), { theme: "black", font: "sans", lineHeight: "loose", margin: "wide", size: 120 });
  assert.deepEqual(normalizeAppearance({ theme: "neon", font: "comic", lineHeight: 9, margin: null, size: "x" }), DEFAULT_APPEARANCE);
  assert.equal(normalizeAppearance({ size: 9999 }).size, 180); assert.equal(normalizeAppearance({ size: 1 }).size, 70);
});
test("clampSize: zaokrągla do kroku 10 i trzyma zakres", () => { assert.equal(clampSize(104), 100); assert.equal(clampSize(106), 110); assert.equal(clampSize(0), 70); assert.equal(clampSize(500), 180); });
test("motywy: auto zależy od ustawienia systemu, każdy ma kolor paska, cztery motywy + auto", () => {
  assert.equal(resolveTheme("auto", true), "dark"); assert.equal(resolveTheme("auto", false), "light");
  for (const t of ["light", "sepia", "dark", "black"]) { assert.equal(resolveTheme(t, true), t); assert.match(THEME_COLORS[t], /^#[0-9a-f]{6}$/); }
  assert.deepEqual(THEMES.map((t) => t.id), ["auto", "light", "sepia", "dark", "black"]);
  assert.equal(THEME_COLORS.black, "#000000");
});
test("tabele opcji: etykiety po polsku, wartości liczbowe rosnące", () => {
  assert.ok(Object.values(FONTS).every((f) => f.label && f.stack));
  const lh = Object.values(LINE_HEIGHTS).map((l) => l.value); assert.deepEqual([...lh].sort(), lh);
  const mg = Object.values(MARGINS).map((m) => m.px); assert.deepEqual([...mg].sort((a, b) => a - b), mg);
});
test("readerCss: font, interlinia i kolory; elementy potomne wymuszone tylko w motywach nie-jasnych", () => {
  const colors = { bg: "#000", ink: "#bdbdb7", link: "#8fc7a3" };
  const dark = readerCss({ ...DEFAULT_APPEARANCE, font: "sans", lineHeight: "loose" }, "black", colors);
  assert.match(dark, /background:#000!important/); assert.match(dark, /color:#bdbdb7!important/); assert.match(dark, /line-height:2\.05!important/); assert.match(dark, /Roboto/); assert.match(dark, /color:inherit!important/);
  const light = readerCss(DEFAULT_APPEARANCE, "light", { bg: "#fffefa", ink: "#292d28", link: "#335d48" });
  assert.doesNotMatch(light, /color:inherit!important/); assert.match(light, /Georgia/);
});

const TOC = [{ label: "Okładka ", href: "cover.xhtml" }, { label: "Część I", href: "p1.xhtml", subitems: [{ label: " Rozdział 1", href: "text/c1.xhtml" }, { label: "Rozdział 2", href: "text/c2.xhtml#start" }] }, { label: "Część II", href: "p2.xhtml", subitems: [{ label: "Rozdział 3", href: "text/c3.xhtml" }] }, { label: "bez adresu", subitems: [] }];
test("flattenToc: kolejność czytania, poziomy, czyszczenie etykiet, pomijanie pozycji bez adresu", () => {
  const f = flattenToc(TOC);
  assert.deepEqual(f.map((x) => `${x.level}:${x.label}`), ["0:Okładka", "0:Część I", "1:Rozdział 1", "1:Rozdział 2", "0:Część II", "1:Rozdział 3"]);
  assert.deepEqual(flattenToc(null), []); assert.equal(flattenToc([{ href: "a.xhtml", label: "  " }])[0].label, "Bez tytułu");
});
test("currentTocIndex: ostatni rozdział nie dalej niż bieżąca sekcja; -1 przed pierwszym", () => {
  const flat = flattenToc(TOC);
  const spine = { spineItems: [{ href: "OEBPS/cover.xhtml" }, { href: "OEBPS/p1.xhtml" }, { href: "OEBPS/text/c1.xhtml" }, { href: "OEBPS/text/c2.xhtml" }, { href: "OEBPS/p2.xhtml" }, { href: "OEBPS/text/c3.xhtml" }], get() { return null; } };
  const of = makeSpineIndexOf(spine);                          // adresy w spisie są względne — dopasowanie po nazwie pliku
  assert.equal(of("text/c2.xhtml#start"), 3); assert.equal(of("brak.xhtml"), -1);
  const at = (i) => flat[currentTocIndex(flat, i, of)]?.label;
  assert.equal(at(0), "Okładka"); assert.equal(at(2), "Rozdział 1"); assert.equal(at(3), "Rozdział 2"); assert.equal(at(4), "Część II"); assert.equal(at(5), "Rozdział 3");
  assert.equal(currentTocIndex(flat, 0, () => -1), -1);
});
test("baseName: ścieżki i fragmenty", () => { assert.equal(baseName("a/b/c.xhtml#x"), "c.xhtml"); assert.equal(baseName(undefined), ""); });
