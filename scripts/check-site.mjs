// Sprawdza opublikowaną stronę REUP z zewnątrz (to, co widzi Chrome na telefonie).
// Użycie: npm run check-site -- https://TWOJ_LOGIN.github.io/reup/
const raw = process.argv[2];
if (!raw) { console.error("Użycie: npm run check-site -- https://TWOJ_LOGIN.github.io/reup/"); process.exit(1); }
const base = new URL(raw.endsWith("/") || /\.html?$/.test(raw) ? raw : raw + "/");
let bad = 0;
const ok = (m) => console.log(`✓ ${m}`);
const fail = (m, hint = "") => { bad++; console.log(`✗ ${m}${hint ? `\n    → ${hint}` : ""}`); };
async function get(url) {
  try { const r = await fetch(url, { redirect: "follow" }); return { r, ct: r.headers.get("content-type") || "", text: async () => r.text(), buf: async () => Buffer.from(await r.arrayBuffer()) }; }
  catch (e) { return { err: e.message }; }
}

if (base.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(base.hostname)) fail("Adres nie jest HTTPS", "Chrome nie zainstaluje aplikacji ani nie uruchomi service workera na zwykłym http:// (poza localhost).");
else ok(`adres: ${base.href}`);

const page = await get(base);
if (page.err || !page.r.ok) { fail(`Strona się nie otwiera (${page.err || page.r.status})`, "Sprawdź, czy Pages jest włączone (Settings → Pages → gałąź gh-pages) i poczekaj 1–2 minuty."); process.exit(1); }
const html = await page.text();
ok("strona główna odpowiada");
const link = html.match(/<link[^>]+rel=["']manifest["'][^>]*>/i);
const href = link?.[0].match(/href=["']([^"']+)["']/i)?.[1];
if (!href) fail("W index.html nie ma <link rel=\"manifest\">", "Build mógł usunąć odnośnik — sprawdź dist/index.html.");
else ok(`odnośnik do manifestu: ${href}`);

let manifest = null;
const manifestUrl = new URL(href || "manifest.webmanifest", base);
const mf = await get(manifestUrl);
if (mf.err || !mf.r.ok) fail(`Manifest nie jest dostępny: ${manifestUrl.href} (${mf.err || mf.r.status})`, "Plik public/manifest.webmanifest nie trafił do dist albo hosting go nie serwuje.");
else {
  const t = await mf.text();
  try { manifest = JSON.parse(t); ok(`manifest dostępny i poprawny (${mf.ct || "brak typu"})`); }
  catch { fail("Manifest nie jest poprawnym JSON-em", t.trimStart().startsWith("<") ? "Hosting zwraca stronę HTML zamiast pliku (404 → index)." : ""); }
}
if (manifest) {
  for (const f of ["name", "short_name", "start_url", "display", "icons"]) if (!manifest[f]) fail(`W manifeście brakuje pola „${f}”`);
  if (!["standalone", "fullscreen", "minimal-ui"].includes(manifest.display)) fail(`display=${manifest.display} — Chrome oferuje instalację tylko dla standalone/fullscreen/minimal-ui`);
  const sizes = new Set();
  for (const i of manifest.icons || []) {
    const u = new URL(i.src, manifestUrl);
    const ic = await get(u);
    if (ic.err || !ic.r.ok || !/image\//.test(ic.ct)) fail(`Ikona niedostępna: ${u.href} (${ic.err || ic.r.status} ${ic.ct})`);
    else { ok(`ikona ${i.sizes} (${i.purpose || "any"})`); sizes.add(i.sizes); }
  }
  for (const need of ["192x192", "512x512"]) if (!sizes.has(need)) fail(`Brak działającej ikony ${need} — wymóg Chrome do instalacji`);
  const start = new URL(manifest.start_url || ".", manifestUrl), scope = new URL(manifest.scope || ".", manifestUrl);
  if (!start.pathname.startsWith(scope.pathname)) fail(`start_url (${start.pathname}) leży poza scope (${scope.pathname})`);
  else ok(`start_url ${start.pathname}, scope ${scope.pathname}`);
}

const sw = await get(new URL("sw.js", base));
if (sw.err || !sw.r.ok || /text\/html/.test(sw.ct)) fail(`sw.js nie jest dostępny pod ${new URL("sw.js", base).href}`, "Bez service workera Chrome często nie oferuje instalacji; plik public/sw.js musi być w dist.");
else { const t = await sw.text(); /addEventListener\(["']fetch["']/.test(t) ? ok(`service worker dostępny (${sw.ct || "brak typu"}), ma obsługę fetch`) : fail("sw.js nie ma obsługi zdarzenia fetch"); }

const asset = async (rel, label, mustJson = false) => {
  const a = await get(new URL(rel, base));
  if (a.err || !a.r.ok) return fail(`${label}: niedostępne (${a.err || a.r.status})`, rel);
  const t = await a.text();
  if (t.trimStart().startsWith("<")) return fail(`${label}: hosting zwrócił stronę HTML zamiast pliku`, rel);
  if (mustJson) { try { const j = JSON.parse(t); const n = j.count ?? j.entries?.length; ok(`${label}: OK${n ? ` (${n} haseł)` : ""}, ${(t.length / 1048576).toFixed(1)} MB`); } catch { fail(`${label}: niepoprawny JSON`); } }
  else ok(`${label}: OK`);
};
await asset("dictionary/krumeto.json", "słownik Krumeto", true);
await asset("dictionary/own.json", "baza własna");
await asset("dictionary/krumeto-THIRD_PARTY_NOTICES.txt", "THIRD_PARTY_NOTICES (wymóg licencyjny)");
await asset("dictionary/krumeto-LICENSE-DATA.md", "LICENSE-DATA (wymóg licencyjny)");

console.log(bad ? `\n${bad} problem(ów). Wklej ten wynik, jeśli potrzebujesz pomocy.` : "\nWszystko wygląda poprawnie. Jeśli Chrome nadal nie oferuje instalacji, sprawdź DevTools → Application → Manifest (sekcja Installability).");
process.exit(bad ? 1 : 0);
