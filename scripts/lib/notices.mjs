// Dokumenty licencyjne źródła mogą mieć różne nazwy (np. na serwerze Krumeto: third-party-notices.txt,
// a w opisie: THIRD_PARTY_NOTICES.txt). Dopasowujemy bez względu na wielkość liter i różnicę „_” / „-”.
import { readdir, copyFile } from "node:fs/promises";
import path from "node:path";

const key = (n) => n.toLowerCase().replaceAll("_", "-");
export const NOTICE_FILES = [
  { canonical: "LICENSE-DATA.md", out: "krumeto-LICENSE-DATA.md" },
  { canonical: "THIRD_PARTY_NOTICES.txt", out: "krumeto-THIRD_PARTY_NOTICES.txt" },
  { canonical: "LICENSE", out: "krumeto-LICENSE.txt" },
  { canonical: "README.md", out: "krumeto-SOURCE-README.md" }
];

/** Znajduje w `dir` plik odpowiadający nazwie kanonicznej (null, jeśli brak). */
export async function findNotice(dir, canonical) {
  let files = [];
  try { files = await readdir(dir); } catch { return null; }
  return files.find((f) => key(f) === key(canonical)) || null;
}

/** Kopiuje dostępne dokumenty z `from` do `to`: pod nazwą kanoniczną lub podaną w `out`. */
export async function copyNotices(from, to, { useOut = false } = {}) {
  const copied = [];
  for (const n of NOTICE_FILES) {
    const found = await findNotice(from, n.canonical);
    if (!found) continue;
    const target = useOut ? n.out : n.canonical;
    await copyFile(path.join(from, found), path.join(to, target));
    copied.push(target);
  }
  return copied;
}
