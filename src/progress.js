// Zapis pozycji czytania (opóźniony zapis, zapis przy zamknięciu).
import * as store from "./db.js";
import { S } from "./state.js";
import { toast } from "./dom.js";

export function scheduleSave(id, patch) {
  S.pending = { id, patch: { ...(S.pending?.id === id ? S.pending.patch : {}), ...patch } };
  clearTimeout(S.saveTimer);
  S.saveTimer = setTimeout(flushSave, 300);
}

export async function flushSave() {
  clearTimeout(S.saveTimer);
  const p = S.pending; S.pending = null;
  if (!p) return;
  try { await store.updateBook(p.id, p.patch); } catch (e) { console.error("Zapis pozycji nie powiódł się", e); toast("Nie udało się zapisać postępu czytania.", true); }
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSave(); });

window.addEventListener("pagehide", flushSave);
