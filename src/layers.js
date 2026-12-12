// Przycisk „Wstecz” Androida: warstwy historii przeglądarki.
import { S } from "./state.js";

/* ---------- przycisk „Wstecz” (warstwy historii) ---------- */
// Każda nakładka (czytnik, ustawienia, spis treści, wygląd, tłumaczenie) dodaje wpis do historii przeglądarki,
// dzięki czemu „Wstecz” w Androidzie zamyka najwyższą warstwę, a dopiero na bibliotece zamyka aplikację.
const layers = [];       // { name, hide } — hide() tylko chowa element, bez ruszania historii

export function openLayer(name, hide) {
  if (layers.some((l) => l.name === name)) return;
  layers.push({ name, hide });
  history.pushState({ reup: name }, "");
}

export function closeLayer(name) {                 // zamknięcie z kodu/przycisku: schowaj + usuń wpis historii
  const i = layers.findLastIndex((l) => l.name === name);
  if (i < 0) return false;
  const top = i === layers.length - 1;
  layers.splice(i, 1);
  if (top) { S.ignorePops++; history.back(); }
  return true;
}

export function replaceLayer(oldName, newName, hide) {   // podmiana w miejscu (bez back+push w jednym tyknięciu, które myli historię)
  const i = layers.findLastIndex((l) => l.name === oldName);
  if (i < 0) { openLayer(newName, hide); return; }
  layers[i] = { name: newName, hide };
  history.replaceState({ reup: newName }, "");
}

export function closeAllLayers() {
  const n = layers.length;
  layers.length = 0;
  if (n) { S.ignorePops++; history.go(-n); }
}

window.addEventListener("popstate", () => {
  if (S.ignorePops > 0) { S.ignorePops--; return; }
  layers.pop()?.hide();                      // „Wstecz” użytkownika: schowaj najwyższą warstwę
});

if (history.state?.reup) history.replaceState(null, "");   // po odświeżeniu nie zostawiamy osieroconego wpisu
