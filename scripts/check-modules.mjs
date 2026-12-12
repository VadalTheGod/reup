// Kontrola spójności modułów: nazwy użyte, ale niezadeklarowane ani niezaimportowane, oraz importy nazw, których moduł nie eksportuje.
// Użycie: npm run check [-- --dir src]. Wymaga pakietu `typescript` (devDependency; uruchamia tylko analizę, nic nie kompiluje).
import fs from "node:fs";
import path from "node:path";

let ts;
try { ts = (await import("typescript")).default; }
catch { console.error("Brak pakietu typescript — uruchom najpierw: npm install"); process.exit(2); }

const i = process.argv.indexOf("--dir");
const dir = path.resolve(i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : "src");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => path.join(dir, f));
const program = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, skipLibCheck: true, strict: false, types: [] });
// 2304/2552/258x/259x: „Cannot find name” (dla `$` TypeScript podpowiada jQuery — inny kod); 2305/2459/2614/2724: import nazwy, której moduł nie eksportuje
const CODES = new Set([2304, 2552, 2580, 2581, 2582, 2583, 2584, 2591, 2592, 2593, 2305, 2459, 2614, 2724]);
const found = ts.getPreEmitDiagnostics(program)
  .filter((d) => CODES.has(d.code) && d.file && d.file.fileName.startsWith(dir))
  .map((d) => ({ file: path.basename(d.file.fileName), line: d.file.getLineAndCharacterOfPosition(d.start).line + 1, msg: ts.flattenDiagnosticMessageText(d.messageText, " ").slice(0, 110) }))
  .filter((d) => !/__APP_VERSION__/.test(d.msg));               // wstrzykiwane przez Vite podczas budowy
for (const d of found) console.log(`${d.file}:${d.line}  ${d.msg}`);
console.log(found.length ? `PROBLEMY: ${found.length}` : `OK — ${files.length} modułów, brak niezdefiniowanych nazw i brakujących eksportów`);
process.exit(found.length ? 1 : 0);
