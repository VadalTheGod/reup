// Odczyt tekstu z EPUB w Node (bez DOM): kolejność rozdziałów wg spine, zamiana XHTML na zwykły tekst.
import JSZip from "jszip";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", shy: "", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", uuml: "ü", ouml: "ö", auml: "ä" };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** XHTML → tekst: bez skryptów/stylów/nagłówka, akapity i nagłówki jako osobne wiersze. */
export function xhtmlToText(html) {
  const body = html.replace(/<head[\s\S]*?<\/head>/gi, " ").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
  const withBreaks = body.replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section|article|dd|dt)>|<br\s*\/?>/gi, "\n");
  const text = decodeEntities(withBreaks.replace(/<[^>]+>/g, ""));
  return text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

const attr = (tag, name) => tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
const dirOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");
const resolve = (base, href) => {
  const parts = (base + decodeURI(href.split("#")[0])).split("/"), out = [];
  for (const p of parts) { if (p === "..") out.pop(); else if (p !== "." && p !== "") out.push(p); }
  return out.join("/");
};

/** Zwraca { title, author, chapters: [{ href, text }] } w kolejności czytania. */
export async function readEpub(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const container = zip.file("META-INF/container.xml");
  if (!container) throw new Error("To nie jest EPUB (brak META-INF/container.xml).");
  const opfPath = attr((await container.async("string")).match(/<rootfile\s[^>]*>/i)?.[0] || "", "full-path");   // <rootfiles> to NIE <rootfile>
  const opfFile = opfPath && zip.file(opfPath);
  if (!opfFile) throw new Error("Nie znaleziono pliku OPF z opisem książki.");
  const opf = await opfFile.async("string"), base = dirOf(opfPath);
  const dc = (n) => decodeEntities((opf.match(new RegExp(`<dc:${n}[^>]*>([\\s\\S]*?)</dc:${n}>`, "i"))?.[1] || "").replace(/<[^>]+>/g, "").trim());
  const manifest = new Map();
  for (const m of opf.matchAll(/<item\b[^>]*>/gi)) { const id = attr(m[0], "id"), href = attr(m[0], "href"); if (id && href) manifest.set(id, { href, type: attr(m[0], "media-type") || "" }); }
  const chapters = [];
  for (const m of opf.matchAll(/<itemref\b[^>]*>/gi)) {
    const item = manifest.get(attr(m[0], "idref"));
    if (!item || !/x?html/i.test(item.type) || /linear\s*=\s*["']no["']/i.test(m[0])) continue;
    const path = resolve(base, item.href), f = zip.file(path);
    if (f) chapters.push({ href: path, text: xhtmlToText(await f.async("string")) });
  }
  if (!chapters.length) throw new Error("W EPUB nie znaleziono rozdziałów (spine jest pusty).");
  return { title: dc("title"), author: dc("creator"), chapters };
}
