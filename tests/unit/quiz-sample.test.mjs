import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const run = (args) => spawnSync(process.execPath, ["scripts/quiz-sample.mjs", ...args], { encoding: "utf8" });
const dict = (withZ) => {
  const e = {}; const words = ["house", "car", "tree", "table", "water", "bread", "garden", "window", "mother", "father", "street", "market"];
  words.forEach((w, i) => { e[w] = { m: [`tł_${w}`], p: ["noun"], l: i % 2 ? "A2" : "B1", ...(withZ ? { z: 40 + i } : {}) }; });
  e.london = { m: ["Londyn"], p: ["name"] };
  return JSON.stringify({ entries: e });
};

test("quiz-sample: wypisuje statystyki puli i pytania z poprawną odpowiedzią oznaczoną *, bez imion własnych", async () => {
  const f = path.join(await mkdtemp(path.join(tmpdir(), "qs-")), "krumeto.json"); await writeFile(f, dict(true));
  const r = run(["--file", f, "--n", "5", "--difficulty", "medium", "--seed", "3"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Pula pytań: 12 słów \(z 13 haseł\)/); assert.match(r.stdout, /z częstością: 12/);
  const lines = r.stdout.split("\n").filter((l) => /^\s*\d+\./.test(l));
  assert.equal(lines.length, 5);
  for (const l of lines) { assert.equal((l.match(/\*/g) || []).length, 1, l); assert.doesNotMatch(l, /Londyn/); }
  assert.equal(run(["--file", f, "--n", "5", "--seed", "3"]).stdout, r.stdout, "to samo ziarno → te same pytania");
});
test("quiz-sample: ostrzega, gdy słownik nie ma częstości; czytelny błąd dla złego pliku i poziomu", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "qs-")), f = path.join(dir, "k.json"); await writeFile(f, dict(false));
  assert.match(run(["--file", f, "--n", "2"]).stdout, /nie ma danych o częstości/);
  assert.notEqual(run(["--file", path.join(dir, "nie-ma.json")]).status, 0);
  assert.notEqual(run(["--file", f, "--difficulty", "mega"]).status, 0);
});
