// Pobiera pliki danych słownika do data-source/krumeto/ (jednorazowo, wymaga internetu).
// Adres danych Krumeto NIE jest znany tym skryptem — podaj go jawnie:
//   npm run download-dictionary -- --url https://…/plik1.json --url https://…/plik2.json [--license-url https://…/LICENSE]
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const urls = [], licenseUrls = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--url") urls.push(argv[++i]);
  else if (argv[i] === "--license-url") licenseUrls.push(argv[++i]);
}
if (!urls.length) {
  console.error("Podaj adres(y) danych: --url <adres> (można wielokrotnie). Skrypt nie zgaduje źródła Krumeto.\nAlternatywa: wrzuć pliki ręcznie do data-source/krumeto/ — patrz README.");
  process.exit(1);
}
const destination = path.resolve("data-source/krumeto");
await mkdir(destination, { recursive: true });

async function download(url) {
  const response = await fetch(url, { headers: { "User-Agent": "czytnik-epub-private-app" } });
  if (!response.ok) throw new Error(`Pobieranie nie powiodło się (${response.status}): ${url}`);
  return response.text();
}
for (const url of urls) {
  const text = await download(url);
  JSON.parse(text); // walidacja: oczekujemy JSON
  const name = path.basename(new URL(url).pathname) || "data.json";
  await writeFile(path.join(destination, name.endsWith(".json") ? name : `${name}.json`), text, "utf8");
  console.log(`Pobrano ${name}`);
}
for (const [i, url] of licenseUrls.entries()) {
  await writeFile(path.join(destination, i === 0 ? "LICENSE" : `LICENSE-${i + 1}`), await download(url), "utf8");
  console.log(`Pobrano licencję: ${url}`);
}
console.log("Uzupełnij data-source/krumeto/SOURCE.json (wzór: SOURCE.example.json), potem: npm run build-dictionary");
