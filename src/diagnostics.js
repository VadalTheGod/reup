// Diagnostyka: dziennik ostatnich błędów i raport tekstowy do wklejenia autorowi.
// Czyste funkcje (testowane). Raport zawiera TYLKO liczby i stan — bez tytułów książek, tekstów i słówek użytkownika.

export const MAX_ERRORS = 20;
const MAX_MSG = 300;

/** Dodaje błąd do dziennika (najnowsze na końcu, bez duplikatów z rzędu, do MAX_ERRORS pozycji). */
export function pushError(list, { t = Date.now(), src = "app", msg = "" }, max = MAX_ERRORS) {
  const message = String(msg ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_MSG) || "(pusty komunikat)";
  const out = Array.isArray(list) ? [...list] : [];
  const last = out.at(-1);
  if (last && last.src === src && last.msg === message) out[out.length - 1] = { ...last, t, n: (last.n || 1) + 1 };
  else out.push({ t, src, msg: message, n: 1 });
  return out.slice(-max);
}

/** Argumenty console.error(...) → jeden krótki tekst. */
export function formatArgs(args) {
  return args.map((a) => {
    if (a instanceof Error) return `${a.name}: ${a.message}`;
    if (typeof a === "string") return a;
    try { return JSON.stringify(a)?.slice(0, 120) ?? String(a); } catch { return String(a); }
  }).join(" ");
}

const pad = (n) => String(n).padStart(2, "0");
export const isoLocal = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const mb = (b) => (b / 1048576 >= 10 ? Math.round(b / 1048576) : (b / 1048576).toFixed(1));
const yn = (v) => (v === undefined || v === null ? "brak danych" : v ? "tak" : "nie");
const num = (v) => (Number.isFinite(v) ? v.toLocaleString("pl-PL").replace(/[\u00a0\u202f]/g, " ") : "brak danych");   // zwykła spacja: raport bywa wklejany do czatu

/** Raport tekstowy z obiektu informacji (patrz diagnostics-ui.js — tam jest zbierany). Pola brakujące → „brak danych”. */
export function buildReport(info = {}, now = Date.now()) {
  const d = info.dict || {}, k = d.krumeto || {}, o = d.own || {}, q = info.quiz || {}, pool = q.pool || {}, st = info.storage || {}, db = info.db || {}, sw = info.sw || {}, b = info.backup || {};
  const L = [];
  L.push(`REUP ${info.version || "?"} — informacje diagnostyczne`);
  L.push(`Wygenerowano: ${isoLocal(now)}`);
  L.push("Raport nie zawiera tytułów książek, ich tekstów ani Twoich słówek — tylko liczby i stan aplikacji.");
  L.push("", "Urządzenie");
  L.push(`  Przeglądarka: ${info.ua || "brak danych"}`);
  L.push(`  Język: ${info.lang || "brak danych"}; ekran: ${info.screen ? `${info.screen.w}×${info.screen.h} @${info.screen.dpr}x` : "brak danych"}`);
  L.push(`  Tryb: ${info.standalone ? "zainstalowana aplikacja" : "karta przeglądarki"}; dotyk: ${yn(info.touch)}; online: ${yn(info.online)}`);
  L.push("", "Aplikacja");
  L.push(`  Service Worker: ${sw.state || "brak danych"}${sw.caches?.length ? `; pamięć podręczna: ${sw.caches.join(", ")}` : ""}`);
  L.push(`  Pamięć: trwała: ${yn(st.persisted)}${st.quota ? `; zajęte ${mb(st.usage || 0)} MB z ok. ${mb(st.quota)} MB` : ""}`);
  L.push("", "Dane");
  L.push(`  Baza IndexedDB: wersja ${db.version ?? "brak danych"}`);
  L.push(`  Książek: ${num(db.books)}, plików: ${num(db.files)}, okładek: ${num(db.covers)}, trudnych słówek: ${num(db.hardWords)}`);
  L.push("", "Słownik");
  L.push(`  Krumeto: ${k.status || "brak danych"}${k.status === "ready" ? `; haseł ${num(k.count)}, wyrażeń ${num(k.phrases)}, form ${num(k.forms)}${k.builtAt ? `; zbudowany ${k.builtAt}` : ""}` : k.error ? ` (${k.error})` : ""}`);
  L.push(`  Baza własna: ${o.status || "brak danych"}${o.status === "ready" ? `; wpisów ${num(o.count)} (automatycznych ${num(o.auto)}), form ${num(o.forms)}, wyrażeń ${num(o.phrases)}` : ""}`);
  L.push(`  Pula Rozgrzewki: ${pool.total != null ? `${num(pool.total)} słów (łatwe ${num(pool.easy)}, średnie ${num(pool.medium)}, trudne ${num(pool.hard)}; z częstością ${num(pool.withFrequency)})` : "brak danych"}`);
  L.push("", "Ustawienia");
  L.push(`  Rozgrzewka: ${q.settings ? `${q.settings.enabled ? "włączona" : "wyłączona"}, pytań ${q.settings.questions}, odstęp ${q.settings.interval}, trudność ${q.settings.difficulty}` : "brak danych"}`);
  L.push(`  Wygląd: motyw ${info.appearance?.theme ?? "?"}, rozmiar ${info.appearance?.size ?? "?"}%; ekran nie gaśnie: ${yn(info.wake)}; pełny ekran: ${yn(info.fullscreen)}`);
  L.push(`  Ostatnia kopia zapasowa: ${b.text || "brak danych"}`);
  const errs = Array.isArray(info.errors) ? info.errors : [];
  L.push("", `Ostatnie błędy (${errs.length})`);
  if (!errs.length) L.push("  brak");
  for (const e of errs) L.push(`  ${isoLocal(e.t)} [${e.src}] ${e.msg}${e.n > 1 ? ` (×${e.n})` : ""}`);
  return L.join("\n");
}
