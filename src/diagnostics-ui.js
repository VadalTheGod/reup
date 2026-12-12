// Diagnostyka (interfejs): dziennik błędów w pamięci i w bazie oraz ekran „Pokaż informacje diagnostyczne”.
import * as store from "./db.js";
import { S } from "./state.js";
import { $, hooks, toast } from "./dom.js";
import { APP_VERSION, dict, touchQuery } from "./env.js";
import { buildReport, formatArgs, pushError } from "./diagnostics.js";
import { poolStats } from "./quiz.js";
import { backupAgeText } from "./backup.js";

let saveTimer = null;
/** Zapisuje błąd w dzienniku (z krótkim opóźnieniem utrwala go w bazie, żeby przetrwał odświeżenie). */
export function logError(src, msg) {
  S.errorLog = pushError(S.errorLog, { src, msg });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.setSetting("errorLog", S.errorLog).catch(() => {}), 400);
}

export function installErrorLogging() {
  hooks.onError = logError;
  window.addEventListener("error", (e) => logError("błąd", e.message || e.error?.message || "nieznany błąd"));
  window.addEventListener("unhandledrejection", (e) => logError("obietnica", formatArgs([e.reason])));
  const original = console.error.bind(console);
  console.error = (...args) => { logError("konsola", formatArgs(args)); original(...args); };
}

/** Po starcie: dołącza błędy zapisane w poprzednich uruchomieniach (starsze przed nowszymi). */
export async function loadErrorLog() {
  try { const saved = await store.getSetting("errorLog", []); S.errorLog = [...(Array.isArray(saved) ? saved : []), ...S.errorLog].slice(-20); } catch { /* brak dziennika */ }
}

export async function collectDiagnostics() {
  const nav = navigator;
  const [db, est, persisted, reg, cacheNames] = await Promise.all([
    store.dbStats().catch(() => null), nav.storage?.estimate?.().catch(() => null), nav.storage?.persisted?.().catch(() => undefined),
    nav.serviceWorker?.getRegistration?.().catch(() => null), typeof caches !== "undefined" ? caches.keys().catch(() => []) : Promise.resolve([])
  ]);
  const k = dict.state.krumeto, o = dict.state.own;
  return {
    version: APP_VERSION, ua: nav.userAgent, lang: nav.language,
    screen: { w: innerWidth, h: innerHeight, dpr: Math.round((devicePixelRatio || 1) * 100) / 100 },
    standalone: matchMedia("(display-mode: standalone)").matches || nav.standalone === true, touch: touchQuery.matches, online: nav.onLine,
    sw: { state: !("serviceWorker" in nav) ? "niedostępny" : reg ? (reg.waiting ? "aktywny, nowa wersja czeka" : reg.active ? "aktywny" : "instaluje się") : "brak (tryb deweloperski albo jeszcze nie zarejestrowany)", caches: cacheNames },
    storage: { persisted, usage: est?.usage, quota: est?.quota }, db: db || {},
    dict: { krumeto: { status: k.status, count: k.count, phrases: k.phrases, forms: k.forms, builtAt: k.meta?.builtAt?.slice?.(0, 10), error: k.error }, own: { status: o.status, count: o.count, auto: o.auto, forms: o.forms, phrases: o.phrases } },
    quiz: { settings: S.quizSettings, pool: poolStats(dict.quizPool().pool) },
    appearance: S.appearance, wake: S.wakePref, fullscreen: S.fullscreenPref, backup: { text: backupAgeText(S.lastBackup) }, errors: S.errorLog
  };
}

async function renderDiagnostics() { $("diag-text").value = buildReport(await collectDiagnostics()); }

$("diag-show").addEventListener("click", async () => {
  const box = $("diag-text");
  if (!box.classList.contains("hidden")) { for (const id of ["diag-text", "diag-copy", "diag-clear"]) $(id).classList.add("hidden"); $("diag-show").textContent = "Pokaż informacje diagnostyczne"; return; }
  await renderDiagnostics();
  for (const id of ["diag-text", "diag-copy", "diag-clear"]) $(id).classList.remove("hidden");
  $("diag-show").textContent = "Ukryj informacje diagnostyczne";
});
$("diag-copy").addEventListener("click", async () => {
  const box = $("diag-text");
  try { await navigator.clipboard.writeText(box.value); toast("Skopiowano informacje diagnostyczne."); }
  catch { box.focus(); box.select(); toast(document.execCommand?.("copy") ? "Skopiowano informacje diagnostyczne." : "Nie udało się skopiować — zaznacz tekst i skopiuj ręcznie."); }
});
$("diag-clear").addEventListener("click", async () => {
  S.errorLog = [];
  await store.setSetting("errorLog", []).catch(() => {});
  await renderDiagnostics();
  toast("Wyczyszczono listę błędów.");
});
