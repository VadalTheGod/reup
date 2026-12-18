// ATRAPA `epubjs` (tylko do testu dymnego): czyta tytuł/autora i treść rozdziałów z nieskompresowanego EPUB
// i renderuje je w prawdziwym iframe, wywołując hooki/zdarzenia tak jak robi to epub.js.
// 1×1 PNG (atrapa okładki — prawdziwy epub.js zwraca blob: z archiwum)
const COVER = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
export default function ePub(data) {
  const text = new TextDecoder().decode(new Uint8Array(data));
  if (!text.includes("application/epub+zip")) throw new Error("to nie jest EPUB");
  const title = /<dc:title>([^<]*)/.exec(text)?.[1];
  const creator = /<dc:creator>([^<]*)/.exec(text)?.[1];
  const hrefs = ["c1.xhtml", "c2.xhtml", "c3.xhtml", "c4.xhtml", "c5.xhtml"];
  const toc = [...text.matchAll(/<li><a href="([^"]+)">([^<]*)<\/a><\/li>/g)].map((m) => ({ href: m[1], label: m[2], subitems: [] }));
  const chapters = [...text.matchAll(/<body>([\s\S]*?)<\/body>/g)].map((m) => m[1]).filter((b) => b.includes("<h1>"));
  return {
    ready: Promise.resolve(),
    spine: {
      length: chapters.length,
      get: (target) => { const i = typeof target === "number" ? target : hrefs.indexOf(String(target).split("#")[0].replace(/^.*\//, "")); return i >= 0 && i < chapters.length ? { href: hrefs[i], index: i } : null; },
      spineItems: hrefs.slice(0, chapters.length).map((h, i) => ({ href: "OEBPS/" + h, index: i }))
    },
    loaded: { metadata: Promise.resolve({ title, creator }), navigation: Promise.resolve({ toc }) },
    locations: { length: () => window.__locLen || 0, generate: async () => {}, save: () => "[]", load() {}, percentageFromCfi: () => 0, cfiFromPercentage: () => "cfi-1" },   // __locLen steruje „liczbą lokalizacji”; cfi-1 = rozdział 2 (odróżnia ścieżkę lokalizacji od ścieżki po rozdziałach)
    destroy() {},
    coverUrl: async () => (text.includes("cover-image") ? COVER : null),
    renderTo(id) {
      const host = document.getElementById(id);
      const iframe = document.createElement("iframe");
      iframe.style.cssText = "width:100%;height:100%;border:0";
      iframe.title = "epub";
      host.append(iframe);
      const handlers = {}, hooks = [];
      let idx = 0;
      const show = () => {
        const doc = iframe.contentDocument;
        doc.open(); doc.write(`<!doctype html><body style="font:28px Georgia;line-height:2">${chapters[idx]}</body>`); doc.close();
        hooks.forEach((h) => h({ document: doc, window: iframe.contentWindow }));
        const loc = { start: { cfi: `cfi-${idx}`, percentage: 0, index: idx } };
        (handlers.relocated || []).forEach((f) => f(loc));
      };
      return {
        themes: { default() {}, fontSize(v) { window.__fontSize = v; } },
        on(evt, fn) { (handlers[evt] ||= []).push(fn); },
        hooks: { content: { register(fn) { hooks.push(fn); } } },
        async display(target) {
          window.__displayed = target || null;
          const href = typeof target === "string" ? target.split("#")[0].replace(/^.*\//, "") : "";
          idx = !target ? 0 : hrefs.includes(href) ? hrefs.indexOf(href) : Number(String(target).split("-")[1]) || 0;
          show();
        },
        getContents: () => [{ document: iframe.contentDocument, window: iframe.contentWindow }],
        resize() { window.__resized = (window.__resized || 0) + 1; },
        next() { idx = Math.min(idx + 1, chapters.length - 1); show(); },
        prev() { idx = Math.max(idx - 1, 0); show(); }
      };
    }
  };
}
