// Ekran nie gaśnie podczas czytania (Wake Lock).
import { S } from "./state.js";

export async function acquireWake() {
  if (!S.wakePref || S.wakeLock || !S.currentBookRecord || document.visibilityState !== "visible" || !navigator.wakeLock?.request) return;
  try { S.wakeLock = await navigator.wakeLock.request("screen"); S.wakeLock.addEventListener?.("release", () => { S.wakeLock = null; }); }
  catch { S.wakeLock = null; }                         // odmowa (np. oszczędzanie baterii) — czytamy dalej, ekran może zgasnąć
}

export function releaseWake() { const w = S.wakeLock; S.wakeLock = null; try { w?.release?.(); } catch { /* ignoruj */ } }

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") acquireWake(); });
