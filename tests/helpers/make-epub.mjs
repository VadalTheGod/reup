// Generator minimalnego, poprawnego EPUB 3 (bez zależności) — do testów importu/otwierania.
import { writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** ZIP bez kompresji (metoda 0). Pierwszy wpis `mimetype` musi być nieskompresowany — spełnia wymóg EPUB. */
export function zipStored(files) {
  const chunks = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBuf = Buffer.from(name, "utf8"), data = Buffer.from(content, "utf8"), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cenBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cenBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cenBuf, end]);
}

/** Minimalny poprawny PNG (jednolity kolor) — okładka przykładowego EPUB. */
export function solidPng(w, h, [r, g, b]) {
  const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk("IEND", Buffer.alloc(0))]);
}

export const SAMPLE_CHAPTERS = [
  ["Chapter One", "<p>She entered the room quietly. The children were running in the garden.</p><p>It was a quiet evening, and the old man watched the stars.</p>"],
  ["Chapter Two", "<p>Suddenly the lights went out. Nobody could find the door.</p><p>Although it was late, they could not stop talking about the city.</p>"],
  ["Chapter Three", "<p>In the morning the house was happy again. The woman smiled at the small child.</p><p>She looked after the child and found out the truth. Please look it up.</p>"]
];

export function buildSampleEpub({ title = "Sample Book", author = "Test Author", cover = true, seed = "" } = {}) {
  const xhtml = (t, body) => `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${t}</title></head><body><h1>${t}</h1>${body}</body></html>`;
  const manifest = SAMPLE_CHAPTERS.map((_, i) => `<item id="c${i + 1}" href="c${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join("");
  const spine = SAMPLE_CHAPTERS.map((_, i) => `<itemref idref="c${i + 1}"/>`).join("");
  const nav = `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol>${SAMPLE_CHAPTERS.map(([t], i) => `<li><a href="c${i + 1}.xhtml">${t}</a></li>`).join("")}</ol></nav></body></html>`;
  const opf = `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:00000000-0000-4000-8000-000000000001</dc:identifier><dc:title>${title}</dc:title>${seed ? `<dc:description>${seed}</dc:description>` : ""}<dc:creator>${author}</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata><manifest>${cover ? '<item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/>' : ""}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${manifest}</manifest><spine>${spine}</spine></package>`;
  return zipStored([
    ["mimetype", "application/epub+zip"],
    ["META-INF/container.xml", `<?xml version="1.0"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`],
    ["OEBPS/content.opf", opf],
    ["OEBPS/nav.xhtml", nav],
    ...SAMPLE_CHAPTERS.map(([t, body], i) => [`OEBPS/c${i + 1}.xhtml`, xhtml(t, body)]),
    ...(cover ? [["OEBPS/cover.png", solidPng(24, 36, [200, 90, 60])]] : [])
  ]);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], "file://").href) {
  const out = process.argv[2] || "tests/fixtures/sample.epub";
  await writeFile(out, buildSampleEpub());
  console.log(`Zapisano ${out}`);
}
