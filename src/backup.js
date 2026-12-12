// Kopia zapasowa: format manifestu i scalanie przy wczytywaniu. Czyste funkcje (testowane w tests/unit).
export const BACKUP_FORMAT = "reup-backup";
export const BACKUP_VERSION = 1;

/** kind: "light" (bez plików) | "full" (z plikami EPUB w books/<hash>.epub). */
export function buildManifest(books, settings, kind, { appVersion = "", now = Date.now(), hardWords = [] } = {}) {
  return {
    format: BACKUP_FORMAT, version: BACKUP_VERSION, kind, createdAt: now, appVersion,
    settings: { fontSize: settings?.fontSize ?? 100, ...(settings?.appearance ? { appearance: settings.appearance } : {}), ...(settings?.quiz ? { quiz: settings.quiz } : {}) },
    hardWords,
    books: books.filter((b) => b.hash).map((b) => ({
      hash: b.hash, title: b.title || "", author: b.author || "", fileName: b.fileName || "", size: b.size || 0,
      addedAt: b.addedAt || 0, progress: b.progress || 0, cfi: b.cfi || null, updatedAt: b.updatedAt || 0,
      ...(kind === "full" ? { file: `books/${b.hash}.epub` } : {})
    }))
  };
}

export function validateManifest(m) {
  if (!m || m.format !== BACKUP_FORMAT || !Array.isArray(m.books)) throw new Error("To nie jest kopia zapasowa REUP.");
  if (m.version > BACKUP_VERSION) throw new Error("Kopia pochodzi z nowszej wersji REUP.");
  if (m.hardWords !== undefined && !Array.isArray(m.hardWords)) throw new Error("Kopia jest uszkodzona (lista trudnych słówek).");
  for (const b of m.books) if (!b || typeof b.hash !== "string" || !/^[0-9a-f]{64}$/.test(b.hash)) throw new Error("Kopia jest uszkodzona (niepoprawny odcisk książki).");
  return m;
}

/** Czy wpis z kopii jest „nowszy” od lokalnego: późniejszy updatedAt, a przy równych — większy postęp. */
export function backupIsNewer(bk, local) {
  const a = bk.updatedAt || 0, b = local.updatedAt || 0;
  return a > b || (a === b && (bk.progress || 0) > (local.progress || 0));
}

/**
 * Plan wczytania kopii.
 *  update  — książka jest w bibliotece, a kopia ma nowszy postęp,
 *  add     — brak książki, a kopia pełna zawiera jej plik,
 *  pending — brak książki i brak pliku (kopia lekka): postęp poczeka, aż użytkownik doda książkę,
 *  same    — książka już jest i jej postęp jest aktualny.
 */
export function planImport(localBooks, backupBooks) {
  const byHash = new Map(localBooks.filter((b) => b.hash).map((b) => [b.hash, b]));
  const plan = { update: [], add: [], pending: [], same: [] };
  const seen = new Set();
  for (const bk of backupBooks) {
    if (seen.has(bk.hash)) continue;          // duplikat w samej kopii
    seen.add(bk.hash);
    const local = byHash.get(bk.hash);
    if (local) (backupIsNewer(bk, local) ? plan.update.push({ id: local.id, bk }) : plan.same.push({ id: local.id, bk }));
    else if (bk.file) plan.add.push(bk);
    else plan.pending.push(bk);
  }
  return plan;
}

export const progressPatch = (bk) => ({ progress: bk.progress || 0, cfi: bk.cfi || null, updatedAt: bk.updatedAt || 0 });
export const backupFileName = (kind, date = new Date()) => `reup-kopia-${kind === "full" ? "pelna" : "lekka"}-${date.toISOString().slice(0, 10)}.${kind === "full" ? "zip" : "json"}`;

/* ---------- przypomnienie o kopii zapasowej ---------- */
export const REMIND_FIRST_DAYS = 7;     // brak jakiejkolwiek kopii: przypominamy, gdy najstarsze dane mają tyle dni
export const REMIND_STALE_DAYS = 30;    // od ostatniej kopii minęło tyle dni
export const SNOOZE_DAYS = 7;           // „Później” wycisza przypomnienie na tyle dni
const DAY = 86400e3;
const daysBetween = (now, then) => Math.max(0, Math.floor((now - then) / DAY));
const plMonths = (n) => (n === 1 ? "miesiąc" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "miesiące" : "miesięcy");

/** „nigdy” / „dziś” / „wczoraj” / „5 dni temu” / „2 miesiące temu” (+ rodzaj i sposób zapisu, jeśli znane). */
export function backupAgeText(last, now = Date.now()) {
  if (!last?.at) return "nigdy";
  const d = daysBetween(now, last.at);
  const age = d === 0 ? "dziś" : d === 1 ? "wczoraj" : d < 31 ? `${d} dni temu` : `${Math.floor(d / 30)} ${plMonths(Math.floor(d / 30))} temu`;
  const how = [last.kind === "full" ? "pełna" : last.kind === "light" ? "lekka" : "", last.via === "share" ? "udostępniona" : last.via === "download" ? "zapisana w Pobranych" : ""].filter(Boolean).join(", ");
  return how ? `${age} (${how})` : age;
}

/** Czy pokazać przypomnienie: null albo { reason: "never" | "stale", days }. Zasada: nigdy nie przypominamy, gdy nie ma danych lub trwa wyciszenie. */
export function needsBackupReminder({ now = Date.now(), lastBackupAt = 0, snoozeUntil = 0, oldestDataAt = 0, hasData = false } = {}) {
  if (!hasData || snoozeUntil > now) return null;
  if (!lastBackupAt) return oldestDataAt && daysBetween(now, oldestDataAt) >= REMIND_FIRST_DAYS ? { reason: "never", days: daysBetween(now, oldestDataAt) } : null;
  const days = daysBetween(now, lastBackupAt);
  return days >= REMIND_STALE_DAYS ? { reason: "stale", days } : null;
}

export const reminderText = (r) => (r.reason === "never"
  ? "Nie masz jeszcze kopii zapasowej. Dane są tylko na tym telefonie — zapisz kopię, żeby nie stracić książek, postępu i trudnych słówek."
  : `Ostatnia kopia zapasowa jest sprzed ${r.days} dni. Zapisz nową, żeby nie stracić ostatniego postępu i słówek.`);
