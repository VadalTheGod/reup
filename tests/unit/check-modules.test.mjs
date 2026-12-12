import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const hasTs = await import("typescript").then(() => true, () => false);
const run = (dir) => new Promise((resolve) => execFile(process.execPath, ["scripts/check-modules.mjs", "--dir", dir], { encoding: "utf8", timeout: 60000 }, (err, stdout, stderr) => resolve({ status: err ? (err.code ?? 1) : 0, stdout, stderr })));
const mk = async (files) => { const d = await mkdtemp(path.join(tmpdir(), "cm-")); for (const [n, c] of Object.entries(files)) await writeFile(path.join(d, n), c); return d; };

test("check-modules: poprawne moduły przechodzą", { skip: !hasTs }, async () => {
  const r = await run(await mk({ "a.js": "export const a = 1;\nexport function f() { return a; }\n", "b.js": 'import { a, f } from "./a.js";\nconsole.log(a, f());\n' }));
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /OK — 2 modułów/);
});
test("check-modules: wykrywa niezdefiniowaną nazwę (także `$`) i import nieistniejącego eksportu", { skip: !hasTs }, async () => {
  const r = await run(await mk({ "a.js": "export const a = 1;\n", "b.js": 'import { a, brakuje } from "./a.js";\nconsole.log(a, brakuje, nieznana);\n$("x");\n' }));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /b\.js:1 .*brakuje/); assert.match(r.stdout, /b\.js:2 .*nieznana/); assert.match(r.stdout, /b\.js:3 .*\$/); assert.match(r.stdout, /PROBLEMY: 3/);
});
