// Linki do Wiktionary (Krumeto prosi o zachowanie odnośnika do hasła). Dane mogą zawierać własny adres (`u`),
// a jeśli go brak, budujemy standardowy adres angielskiej Wiktionary.
export const canonicalWikiUrl = (term) => `https://en.wiktionary.org/wiki/${encodeURIComponent(String(term).trim().replace(/\s+/g, "_"))}#English`;

/** Akceptujemy wyłącznie https do wiktionary.org (dane słownika nie mogą podsunąć innego adresu). */
export function safeWikiUrl(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === "https:" && (u.hostname === "wiktionary.org" || u.hostname.endsWith(".wiktionary.org")) ? u.href : null;
  } catch { return null; }
}

// wielkość liter ma znaczenie (Book ≠ book)
const norm = (url) => { try { const u = new URL(url); return decodeURIComponent(u.origin + u.pathname); } catch { return String(url); } };
/** Czy adres z bazy jest tym samym, co standardowy (wtedy nie zapisujemy go w słowniku — oszczędność miejsca). */
export const isDefaultWikiUrl = (term, url) => norm(url) === norm(canonicalWikiUrl(term));
