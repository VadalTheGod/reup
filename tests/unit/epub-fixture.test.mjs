import test from "node:test";
import assert from "node:assert/strict";
import { buildSampleEpub } from "../helpers/make-epub.mjs";

// Minimalny czytnik ZIP (metoda 0) — sprawdza strukturę wymaganą przez EPUB.
function readStored(buf) {
  const files = new Map();
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const size = buf.readUInt32LE(p + 18), nlen = buf.readUInt16LE(p + 26), xlen = buf.readUInt16LE(p + 28), method = buf.readUInt16LE(p + 8);
    const name = buf.toString("utf8", p + 30, p + 30 + nlen);
    files.set(name, { method, data: buf.subarray(p + 30 + nlen + xlen, p + 30 + nlen + xlen + size) });
    p += 30 + nlen + xlen + size;
  }
  return files;
}
test("przykładowy EPUB: mimetype pierwszy i nieskompresowany, container.xml wskazuje OPF", () => {
  const buf = buildSampleEpub({ title: "T", author: "A" });
  const files = readStored(buf);
  assert.equal([...files.keys()][0], "mimetype");
  assert.equal(files.get("mimetype").method, 0);
  assert.equal(files.get("mimetype").data.toString(), "application/epub+zip");
  assert.match(files.get("META-INF/container.xml").data.toString(), /OEBPS\/content\.opf/);
  const opf = files.get("OEBPS/content.opf").data.toString();
  assert.match(opf, /<dc:title>T<\/dc:title>/);
  for (const i of [1, 2, 3]) assert.ok(files.has(`OEBPS/c${i}.xhtml`));
});
