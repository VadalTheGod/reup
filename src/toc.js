// Spis treści: spłaszczenie drzewa i ustalenie bieżącego rozdziału. Czyste funkcje (testowane).

/** [{label, href, subitems}] → [{label, href, level}] w kolejności czytania. */
export function flattenToc(toc, level = 0, out = []) {
  for (const item of Array.isArray(toc) ? toc : []) {
    const label = String(item?.label ?? "").replace(/\s+/g, " ").trim();
    if (item?.href) out.push({ label: label || "Bez tytułu", href: item.href, level });
    if (item?.subitems?.length) flattenToc(item.subitems, level + 1, out);
  }
  return out;
}

export const baseName = (h) => String(h ?? "").split("#")[0].replace(/^.*\//, "");

/**
 * Indeks pozycji spisu, do której należy bieżąca sekcja książki: ostatnia pozycja, której sekcja
 * (spineIndexOf(href); -1 = nieznana) jest nie dalej niż bieżąca. Zwraca -1 przed pierwszym rozdziałem.
 */
export function currentTocIndex(flat, currentSpineIndex, spineIndexOf) {
  let best = -1, bestIdx = -1;
  flat.forEach((item, i) => {
    const idx = spineIndexOf(item.href);
    if (idx >= 0 && idx <= currentSpineIndex && idx >= bestIdx) { best = i; bestIdx = idx; }
  });
  return best;
}

/** Funkcja href → numer sekcji: najpierw bezpośrednio, potem po samej nazwie pliku (adresy w spisie bywają względne). */
export function makeSpineIndexOf(spine) {
  const items = spine?.spineItems || [];
  const byBase = new Map(items.map((s, i) => [baseName(s.href), s.index ?? i]));
  return (href) => {
    let idx = -1;
    try { idx = spine?.get?.(href)?.index ?? -1; } catch { /* ignoruj */ }
    return idx >= 0 ? idx : (byBase.get(baseName(href)) ?? -1);
  };
}
