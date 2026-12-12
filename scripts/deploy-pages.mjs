// Publikacja REUP na GitHub Pages jednym poleceniem:
//   npm run deploy -- --repo TWOJ_LOGIN/reup            (pierwszy raz)
//   npm run deploy                                      (kolejne razy — adres bierze z `git remote origin`)
// Kroki: kontrola → build → sprawdzenie dist → (opcjonalnie) kod źródłowy na main → dist na gałąź gh-pages → adres strony.
// Opcje: --repo <url|login/repo>  --source / --no-source  --create (gh)  --no-build  --yes  --dry-run
//        --ssh / --https (wymuszenie protokołu dla skrótu login/repo; domyślnie wykrywane)  --allow-missing-notices  --dist <katalog>  --project-dir <katalog>  --branch <nazwa> (domyślnie gh-pages)
import { spawnSync } from "node:child_process";
import { mkdtemp, cp, writeFile, readFile, stat, access, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline/promises";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const projectDir = path.resolve(opt("project-dir", "."));
const distDir = path.resolve(opt("dist", path.join(projectDir, "dist")));
const branch = opt("branch", "gh-pages");
const yes = flag("yes"), dry = flag("dry-run");
const WIN = process.platform === "win32";

const say = (m = "") => console.log(m);
const ok = (m) => console.log(`✓ ${m}`);
const warn = (m) => console.warn(`! ${m}`);
const die = (m, code = 1) => { console.error(`\n✗ ${m}`); process.exit(code); };
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: "utf8", shell: WIN && ["npm", "npx", "gh"].includes(cmd), ...o });
const git = (args, o = {}) => run("git", args, { cwd: projectDir, ...o });
const exists = (p) => access(p).then(() => true, () => false);
async function ask(q) {
  if (yes) return true;
  if (!process.stdin.isTTY) die("Brak terminala do potwierdzeń — dodaj --yes, jeśli rozumiesz skutki.");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question(`${q} [t/N] `)).trim().toLowerCase(); rl.close();
  return ["t", "tak", "y", "yes"].includes(a);
}

// ---------- 0. narzędzia ----------
if (run("git", ["--version"]).status !== 0) die("Nie znaleziono `git`. Zainstaluj go (np. `sudo apt install git`) i uruchom ponownie.");

// ---------- 1. adres repozytorium ----------
/** Czy klucz SSH do GitHuba działa? (GitHub odpowiada „successfully authenticated” i kodem 1). */
function sshWorks() {
  const r = run("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=6", "-o", "StrictHostKeyChecking=accept-new", "-T", "git@github.com"]);
  return /successfully authenticated/i.test((r.stdout || "") + (r.stderr || ""));
}
let useSsh = null;   // rozstrzygane leniwie, tylko gdy podano skrót login/repo
function normalizeRepo(r) {
  if (!r) return null;
  if (/^[\w.-]+\/[\w.-]+$/.test(r) && !r.includes("://") && !r.startsWith("/") && !r.startsWith(".")) {
    if (useSsh === null) useSsh = flag("ssh") ? true : flag("https") ? false : sshWorks();
    say(useSsh ? "→ Używam SSH (git@github.com) — wykryto działający klucz." : "→ Używam HTTPS (potrzebny token osobisty zamiast hasła). Dla SSH: --ssh.");
    return useSsh ? `git@github.com:${r}.git` : `https://github.com/${r}.git`;
  }
  return r;
}
let repo = normalizeRepo(opt("repo"));
if (!repo) {
  const r = git(["remote", "get-url", "origin"]);
  if (r.status === 0) repo = r.stdout.trim();
}
if (!repo) die("Podaj repozytorium: npm run deploy -- --repo TWOJ_LOGIN/reup\n(najpierw utwórz je na github.com jako PUBLICZNE, albo dodaj --create, jeśli masz zainstalowane i zalogowane `gh`).");
const m = repo.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
const owner = m?.[1], name = m?.[2];
const pagesUrl = owner ? (name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? `https://${owner}.github.io/` : `https://${owner}.github.io/${name}/`) : null;

// ---------- 2. (opcjonalnie) utworzenie repozytorium przez gh ----------
if (flag("create")) {
  if (!owner) die("--create działa tylko dla adresów github.com.");
  if (run("gh", ["--version"]).status !== 0) die("--create wymaga zainstalowanego i zalogowanego GitHub CLI (`gh auth login`). Utwórz repozytorium ręcznie na github.com jako publiczne.");
  if (dry) say(`[dry-run] gh repo create ${owner}/${name} --public`);
  else {
    const r = run("gh", ["repo", "create", `${owner}/${name}`, "--public"], { stdio: "inherit" });
    if (r.status !== 0) warn("Nie udało się utworzyć repozytorium (może już istnieje) — kontynuuję.");
  }
}

// ---------- 3. build ----------
if (!flag("no-build")) {
  say("→ Buduję aplikację (npm run build)…");
  if (run("npm", ["run", "build"], { cwd: projectDir, stdio: "inherit" }).status !== 0) die("Build się nie powiódł (komunikat powyżej). Nic nie zostało opublikowane.");
}

// ---------- 4. kontrola dist ----------
for (const f of ["index.html", "manifest.webmanifest", "sw.js", "dictionary/own.json", "icons/icon-192.png"])
  if (!(await exists(path.join(distDir, f)))) die(`W ${distDir} brakuje ${f}. Uruchom bez --no-build albo sprawdź, czy build się udał.`);
if (!(await exists(path.join(distDir, "dictionary/krumeto.json"))))
  die("W dist nie ma dictionary/krumeto.json — strona działałaby tylko z bazą własną.\nZbuduj słownik (npm run setup -- <plik .sqlite.zst> albo npm run build-dictionary) i uruchom deploy ponownie.");
ok(`dist gotowy: ${distDir}`);

const notices = ["krumeto-THIRD_PARTY_NOTICES.txt", "krumeto-LICENSE-DATA.md"];
const missing = [];
for (const f of notices) if (!(await exists(path.join(distDir, "dictionary", f)))) missing.push(f);
if (missing.length && !flag("allow-missing-notices"))
  die(`Brakuje dokumentów licencyjnych Krumeto w dist/dictionary: ${missing.join(", ")}.\nPubliczne wystawienie rozpowszechnia zredukowaną bazę (CC BY-SA 4.0), a Krumeto wymaga dołączenia tych plików.\nPobierz je: https://krumeto.com/third-party-notices.txt oraz LICENSE-DATA.md z katalogu https://krumeto.com/dumps/ (obok pliku z danymi),
wrzuć do data-source/krumeto/, uruchom npm run build-dictionary i deploy ponownie.\n(Świadome pominięcie: --allow-missing-notices — wtedy sprawdź warunki licencji samodzielnie.)`);
if (missing.length) warn(`Publikuję BEZ: ${missing.join(", ")} (--allow-missing-notices).`);
else ok("dokumenty licencyjne Krumeto są w dist");

// ---------- 5. potwierdzenie ----------
say(`\nRepozytorium: ${repo}${pagesUrl ? `\nAdres strony: ${pagesUrl}` : ""}\nGałąź ze stroną: ${branch} (nadpisywana przy każdym wdrożeniu — trzyma wyłącznie zawartość dist)`);
say("Strona będzie PUBLICZNA i będzie zawierała zredukowaną bazę Krumeto (rozpowszechnianie na licencji CC BY-SA 4.0).");
if (dry) say("[dry-run] kończę przed jakimkolwiek zapisem do repozytorium.");
if (!dry && !(await ask("Opublikować?"))) die("Przerwano — nic nie zostało wysłane.", 0);

// ---------- 6. (opcjonalnie) kod źródłowy na main ----------
async function pushSource() {
  say("\n→ Kod źródłowy (gałąź main)…");
  if (git(["rev-parse", "--git-dir"], { stdio: "ignore" }).status !== 0) { if (git(["init", "-b", "main"]).status !== 0) die("`git init` nie powiódł się."); ok("zainicjowano repozytorium git"); }
  // plików, które GitHub odrzuci (>100 MB) i dużej surowej bazy nie wysyłamy
  const gi = path.join(projectDir, ".gitignore");
  const have = (await exists(gi)) ? await readFile(gi, "utf8") : "";
  const need = ["node_modules/", "dist/", "data-source/krumeto/*.sqlite", "data-source/krumeto/*.zst", "data-source/krumeto/*.json", "public/dictionary/krumeto.json", "data-source/analysis/", "data-source/extra/", "data-source/backups/"].filter((l) => !have.split(/\r?\n/).includes(l));
  if (need.length) { await appendFile(gi, `${have.endsWith("\n") || !have ? "" : "\n"}${need.join("\n")}\n`); ok(`.gitignore uzupełniony: ${need.join(", ")}`); }
  const files = git(["ls-files", "-co", "--exclude-standard"]).stdout.split("\n").filter(Boolean);
  const big = [];
  for (const f of files) { try { const s = await stat(path.join(projectDir, f)); if (s.size > 95 * 1048576) big.push(`${f} (${(s.size / 1048576).toFixed(0)} MB)`); } catch { /* usunięty */ } }
  if (big.length) die(`Te pliki przekraczają limit GitHuba (100 MB) i zablokowałyby wysyłkę:\n  ${big.join("\n  ")}\nDodaj je do .gitignore (albo przenieś poza projekt) i uruchom ponownie.`);
  git(["add", "-A"]);
  const name_ = git(["config", "user.name"]).stdout.trim() || "REUP deploy", mail = git(["config", "user.email"]).stdout.trim() || "reup@users.noreply.github.com";
  const c = git(["-c", `user.name=${name_}`, "-c", `user.email=${mail}`, "commit", "-m", `REUP ${new Date().toISOString().slice(0, 10)}`]);
  if (c.status !== 0 && !/nothing to commit/i.test(c.stdout + c.stderr)) die(`git commit nie powiódł się:\n${c.stdout}${c.stderr}`);
  ok(c.status === 0 ? "zapisano zmiany (commit)" : "brak nowych zmian do zapisania");
  git(["branch", "-M", "main"]);
  if (dry) { say("[dry-run] git push origin main"); return; }
  git(["remote", "remove", "origin"], { stdio: "ignore" });
  git(["remote", "add", "origin", repo]);
  const p = git(["push", "-u", "origin", "main"], { stdio: "inherit" });
  if (p.status !== 0) die("Wysyłka kodu na main nie powiodła się (komunikat powyżej).\nTypowe przyczyny: brak repozytorium/uprawnień, brak zalogowania (dla HTTPS potrzebny token zamiast hasła), na zdalnym main jest już inna historia.");
  ok("kod wysłany na main");
}
if (dry) { if (flag("source")) say("[dry-run] kod źródłowy: git init (jeśli trzeba), uzupełnienie .gitignore, kontrola plików >95 MB, commit, git push origin main"); }
else if (flag("source") || (!flag("no-source") && (await ask("Wysłać też kod źródłowy (bez dużych danych) na gałąź main?")))) await pushSource();

// ---------- 7. dist → gałąź gh-pages ----------
say(`\n→ Wysyłam stronę na gałąź ${branch}…`);
const tmp = await mkdtemp(path.join(tmpdir(), "reup-pages-"));
await cp(distDir, tmp, { recursive: true });
await writeFile(path.join(tmp, ".nojekyll"), "");            // GitHub nie przepuszcza plików przez Jekyll
const g = (args, o = {}) => run("git", args, { cwd: tmp, ...o });
if (g(["init", "-b", branch]).status !== 0) die("`git init` w katalogu tymczasowym nie powiódł się.");
g(["add", "-A"]);
const author = git(["config", "user.name"]).stdout.trim() || "REUP deploy", email = git(["config", "user.email"]).stdout.trim() || "reup@users.noreply.github.com";
const cm = g(["-c", `user.name=${author}`, "-c", `user.email=${email}`, "commit", "-m", `Wdrożenie REUP ${new Date().toISOString()}`]);
if (cm.status !== 0) die(`commit strony nie powiódł się:\n${cm.stdout}${cm.stderr}`);
if (dry) { say(`[dry-run] git push --force ${repo} ${branch}  (pliki: ${g(["ls-files"]).stdout.split("\n").filter(Boolean).length})`); process.exit(0); }
const push = g(["push", "--force", repo, `${branch}:${branch}`], { stdio: "inherit" });
if (push.status !== 0) die("Wysyłka strony nie powiodła się (komunikat powyżej).\nTypowe przyczyny: repozytorium nie istnieje (utwórz je albo użyj --create), brak zalogowania (dla HTTPS: token osobisty zamiast hasła, albo skonfiguruj SSH), brak uprawnień do zapisu.");
ok(`strona wysłana na gałąź ${branch}`);

// ---------- 8. włączenie Pages (jeśli jest gh) ----------
let pagesEnabled = false;
if (owner && run("gh", ["--version"]).status === 0) {
  const r = run("gh", ["api", "-X", "POST", `repos/${owner}/${name}/pages`, "-f", `source[branch]=${branch}`, "-f", "source[path]=/"]);
  const out = (r.stdout || "") + (r.stderr || "");
  pagesEnabled = r.status === 0 || /already exists|409/i.test(out);
  if (pagesEnabled) ok("GitHub Pages włączone (gh)");
  else warn("Nie udało się włączyć Pages przez `gh` — zrób to ręcznie (poniżej).");
}

say(`
Gotowe. ${pagesEnabled ? "" : `Jeśli to pierwsze wdrożenie, włącz Pages ręcznie:
  github.com/${owner || "TWOJ_LOGIN"}/${name || "reup"} → Settings → Pages → Source: „Deploy from a branch” → Branch: ${branch} / (root) → Save.
`}Strona pojawi się pod adresem po 1–2 minutach:
  ${pagesUrl || "(adres: https://TWOJ_LOGIN.github.io/NAZWA_REPO/)"}

Na telefonie (Chrome): otwórz adres → menu ⋮ → „Zainstaluj aplikację”.
Po wdrożeniu sprawdź w aplikacji: ⚙ → O aplikacji → „Licencje i źródła” (dokumenty Krumeto muszą tam być, bez „BRAK PLIKU”).
Kolejne wdrożenia: npm run deploy`);
