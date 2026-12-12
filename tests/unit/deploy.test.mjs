// Test skryptu deploy na LOKALNYM „zdalnym repozytorium” (bare) — nie na prawdziwym GitHubie.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, truncate } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const git = (cwd, ...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
const hasGit = spawnSync("git", ["--version"]).status === 0;
const deploy = (args) => spawnSync(process.execPath, [path.resolve("scripts/deploy-pages.mjs"), ...args], { encoding: "utf8" });

async function makeDist({ krumeto = true, notices = true } = {}) {
  const d = await mkdtemp(path.join(tmpdir(), "dist-"));
  await mkdir(path.join(d, "dictionary"), { recursive: true }); await mkdir(path.join(d, "icons"), { recursive: true });
  const w = (f, c = "x") => writeFile(path.join(d, f), c);
  await Promise.all([w("index.html", "<html></html>"), w("manifest.webmanifest", "{}"), w("sw.js", "//sw"), w("icons/icon-192.png"), w("dictionary/own.json", "{}"),
    ...(krumeto ? [w("dictionary/krumeto.json", "{}")] : []),
    ...(notices ? [w("dictionary/krumeto-THIRD_PARTY_NOTICES.txt"), w("dictionary/krumeto-LICENSE-DATA.md")] : [])]);
  return d;
}
const bare = async () => { const b = await mkdtemp(path.join(tmpdir(), "remote-")); git(b, "init", "--bare", "-b", "main"); return b; };

test("deploy: dist trafia na gałąź gh-pages z .nojekyll; ponowne wdrożenie nadpisuje", { skip: !hasGit }, async () => {
  const dist = await makeDist(), remote = await bare(), proj = await mkdtemp(path.join(tmpdir(), "proj-"));
  const args = ["--repo", remote, "--no-build", "--no-source", "--yes", "--dist", dist, "--project-dir", proj];
  const r = deploy(args);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const files = git(remote, "ls-tree", "-r", "--name-only", "gh-pages").stdout.split("\n").filter(Boolean).sort();
  for (const f of [".nojekyll", "index.html", "manifest.webmanifest", "sw.js", "dictionary/krumeto.json", "dictionary/krumeto-THIRD_PARTY_NOTICES.txt", "dictionary/krumeto-LICENSE-DATA.md", "icons/icon-192.png"]) assert.ok(files.includes(f), `brak ${f}`);
  await writeFile(path.join(dist, "index.html"), "<html>v2</html>");
  assert.equal(deploy(args).status, 0);
  assert.equal(git(remote, "show", "gh-pages:index.html").stdout, "<html>v2</html>");
  assert.equal(git(remote, "rev-list", "--count", "gh-pages").stdout.trim(), "1", "gałąź ze stroną ma jedną, świeżą historię");
  assert.match(r.stdout, /Settings → Pages/);
});
test("deploy: brak krumeto.json w dist → błąd z instrukcją, nic nie wysłane", { skip: !hasGit }, async () => {
  const remote = await bare();
  const r = deploy(["--repo", remote, "--no-build", "--yes", "--dist", await makeDist({ krumeto: false }), "--project-dir", await mkdtemp(path.join(tmpdir(), "p-"))]);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /krumeto\.json/);
  assert.equal(git(remote, "branch", "--list").stdout.trim(), "");
});
test("deploy: brak dokumentów licencyjnych Krumeto → twardy stop; --allow-missing-notices pozwala świadomie ominąć", { skip: !hasGit }, async () => {
  const dist = await makeDist({ notices: false }), remote = await bare(), proj = await mkdtemp(path.join(tmpdir(), "p-"));
  const base = ["--repo", remote, "--no-build", "--no-source", "--yes", "--dist", dist, "--project-dir", proj];
  const r = deploy(base);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /THIRD_PARTY_NOTICES/); assert.equal(git(remote, "branch", "--list").stdout.trim(), "");
  const r2 = deploy([...base, "--allow-missing-notices"]);
  assert.equal(r2.status, 0, r2.stderr); assert.match(r2.stderr, /BEZ/);
});
test("deploy --dry-run: niczego nie wysyła ani nie zmienia projektu (nawet z --source)", { skip: !hasGit }, async () => {
  const remote = await bare(), proj = await mkdtemp(path.join(tmpdir(), "p-")), dist = await makeDist();
  await writeFile(path.join(proj, "a.txt"), "a");
  const r = deploy(["--repo", remote, "--no-build", "--source", "--dry-run", "--yes", "--dist", dist, "--project-dir", proj]);
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /dry-run/);
  assert.equal(git(remote, "branch", "--list").stdout.trim(), "");
  assert.equal(existsSync(path.join(proj, ".git")), false, "dry-run nie zakłada repozytorium w projekcie");
});
test("deploy --source: kod na main bez dużych danych (sqlite zignorowany)", { skip: !hasGit }, async () => {
  const remote = await bare(), proj = await mkdtemp(path.join(tmpdir(), "p-")), dist = await makeDist();
  await mkdir(path.join(proj, "data-source/krumeto"), { recursive: true });
  await writeFile(path.join(proj, "app.js"), "console.log(1)");
  await writeFile(path.join(proj, "data-source/krumeto/krumeto.sqlite"), ""); await truncate(path.join(proj, "data-source/krumeto/krumeto.sqlite"), 120 * 1048576);   // „duża baza”
  const r = deploy(["--repo", remote, "--no-build", "--source", "--yes", "--dist", dist, "--project-dir", proj]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const tracked = git(remote, "ls-tree", "-r", "--name-only", "main").stdout;
  assert.match(tracked, /app\.js/); assert.doesNotMatch(tracked, /krumeto\.sqlite/);
  assert.match(await readFile(path.join(proj, ".gitignore"), "utf8"), /data-source\/krumeto\/\*\.sqlite/);
});
test("deploy --source: duży plik, który nie jest zignorowany, blokuje wysyłkę z czytelnym komunikatem", { skip: !hasGit }, async () => {
  const remote = await bare(), proj = await mkdtemp(path.join(tmpdir(), "p-")), dist = await makeDist();
  await writeFile(path.join(proj, "wielki.bin"), ""); await truncate(path.join(proj, "wielki.bin"), 120 * 1048576);
  const r = deploy(["--repo", remote, "--no-build", "--source", "--yes", "--dist", dist, "--project-dir", proj]);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /wielki\.bin/); assert.match(r.stderr, /100 MB/);
  assert.equal(git(remote, "branch", "--list").stdout.trim(), "");
});
test("deploy: bez adresu repozytorium i bez remote origin → instrukcja", { skip: !hasGit }, async () => {
  const r = deploy(["--no-build", "--yes", "--dist", await makeDist(), "--project-dir", await mkdtemp(path.join(tmpdir(), "p-"))]);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /--repo/);
});

test("deploy: skrót „login/repo” → adres https i adres strony; repozytorium „login.github.io” → strona w katalogu głównym", async () => {
  const dist = await makeDist(), proj = await mkdtemp(path.join(tmpdir(), "p-"));
  const run = (repo, extra = []) => deploy(["--no-build", "--yes", "--dry-run", "--repo", repo, ...extra, "--dist", dist, "--project-dir", proj]);
  const auto = run("jan/reup");                                          // bez flagi protokół zależy od maszyny (działający klucz SSH → SSH, inaczej HTTPS)
  assert.equal(auto.status, 0, auto.stderr);
  assert.match(auto.stdout, /(git@github\.com:jan\/reup\.git|https:\/\/github\.com\/jan\/reup\.git)/);
  const a = run("jan/reup", ["--https"]);
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /https:\/\/github\.com\/jan\/reup\.git/);
  assert.match(a.stdout, /https:\/\/jan\.github\.io\/reup\//);
  const b = run("https://github.com/Jan/Jan.github.io.git");
  assert.match(b.stdout, /Adres strony: https:\/\/Jan\.github\.io\/\n/);
});

test("deploy: --ssh daje adres git@github.com:…, --https adres https; adres strony liczony tak samo", async () => {
  const dist = await makeDist(), proj = await mkdtemp(path.join(tmpdir(), "p-"));
  const run = (extra) => deploy(["--no-build", "--yes", "--dry-run", "--repo", "jan/reup", ...extra, "--dist", dist, "--project-dir", proj]);
  const a = run(["--ssh"]);
  assert.match(a.stdout, /git@github\.com:jan\/reup\.git/); assert.match(a.stdout, /https:\/\/jan\.github\.io\/reup\//);
  const b = run(["--https"]);
  assert.match(b.stdout, /https:\/\/github\.com\/jan\/reup\.git/);
  assert.match(deploy(["--no-build", "--yes", "--dry-run", "--repo", "git@github.com:Jan/Reup.git", "--dist", dist, "--project-dir", proj]).stdout, /https:\/\/Jan\.github\.io\/Reup\//);   // pełny adres SSH też działa
});
