// Rejestracja service workera i jawne zapisanie zasobów strony do cache.
// Pierwsze wczytanie strony nie jest jeszcze kontrolowane przez SW, więc po aktywacji
// przekazujemy mu listę zasobów, które strona już pobrała (JS, CSS, dane słownika).
export async function registerOffline({ swUrl = "./sw.js", extraUrls = [], onUpdate = null } = {}) {
  if (!("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.register(swUrl);
  if (onUpdate) watchForUpdates(reg, onUpdate);
  await navigator.serviceWorker.ready;
  const origin = location.origin;
  const urls = new Set([new URL("./", document.baseURI).href, ...extraUrls.map((u) => new URL(u, document.baseURI).href)]);
  for (const e of performance.getEntriesByType("resource")) if (e.name.startsWith(origin)) urls.add(e.name);
  (reg.active || navigator.serviceWorker.controller)?.postMessage({ type: "cache-urls", urls: [...urls] });
  return true;
}

/** Nowa wersja czeka w tle (service worker „waiting”) → onUpdate(zastosuj). Wywołanie zastosuj() przeładuje aplikację. */
function watchForUpdates(reg, onUpdate) {
  const announce = () => {
    if (!navigator.serviceWorker.controller || !reg.waiting) return;      // pierwsza instalacja nie jest „aktualizacją”
    onUpdate(() => {
      navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
      reg.waiting.postMessage({ type: "skip-waiting" });
    });
  };
  if (reg.waiting) announce();
  reg.addEventListener("updatefound", () => {
    const w = reg.installing;
    w?.addEventListener("statechange", () => { if (w.state === "installed") announce(); });
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
}
