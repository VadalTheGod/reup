// Instalacja aplikacji (PWA).
import { S } from "./state.js";
import { $, toast } from "./dom.js";

export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function showInstall(on) { $("install-box").classList.toggle("hidden", !on || isStandalone()); }

window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.installEvent = e; showInstall(true); });

window.addEventListener("appinstalled", () => { S.installEvent = null; showInstall(false); toast("REUP został zainstalowany."); });

$("install-app").addEventListener("click", async () => {
  if (!S.installEvent) return;
  const ev = S.installEvent; S.installEvent = null; showInstall(false);
  try { await ev.prompt(); await ev.userChoice; } catch (e) { console.warn("Instalacja", e); }
});

$("install-dismiss").addEventListener("click", () => showInstall(false));
