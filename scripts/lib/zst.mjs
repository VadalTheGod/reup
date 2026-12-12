// Rozpakowanie *.sqlite.zst (zstd): wbudowane w Node ≥ 22.15, w starszych — przez polecenie `zstd`.
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { spawnSync } from "node:child_process";
import zlib from "node:zlib";

export async function toSqlite(input, dest) {
  if (!/\.zst$/i.test(input)) { await copyFile(input, dest); return "kopia"; }
  if (typeof zlib.createZstdDecompress === "function") {
    await pipeline(createReadStream(input), zlib.createZstdDecompress(), createWriteStream(dest));
    return "node:zlib";
  }
  const r = spawnSync("zstd", ["-d", "-f", "-o", dest, input], { stdio: "inherit" });
  if (r.error || r.status !== 0) throw new Error("Nie można rozpakować .zst: potrzebny Node.js ≥ 22.15 albo zainstalowane polecenie `zstd` (https://facebook.github.io/zstd/).");
  return "zstd";
}
