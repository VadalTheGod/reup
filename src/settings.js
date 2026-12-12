// Panel ustawień.
import { S } from "./state.js";
import { MB, fillBackupTarget, refreshBackupStatus } from "./backup-ui.js";
import { $, el } from "./dom.js";
import { APP_VERSION, dict } from "./env.js";
import { refreshQuizSettings } from "./gate.js";
import { closeLayer, openLayer } from "./layers.js";
import { getPending } from "./library.js";
import { isStandalone } from "./pwa.js";

export async function refreshSettings() {
  const pending = Object.values(await getPending());
  $("pending-box").classList.toggle("hidden", !pending.length);
  const list = $("pending-list");
  list.replaceChildren(...pending.map((p) => el("li", "", `${p.title || "Bez tytułu"}${p.author ? ` — ${p.author}` : ""} (${Math.round(p.progress || 0)}%)`)));
  let text = "Nie można sprawdzić stanu ochrony danych w tej przeglądarce.";
  let persisted = false;
  try {
    persisted = await navigator.storage.persisted();
    const est = await navigator.storage.estimate();
    text = (persisted ? "Przeglądarka obiecała trwale przechowywać dane tej aplikacji." : "Dane nie są chronione: przeglądarka może je usunąć, gdy brakuje miejsca. Zrób kopię zapasową.") +
      (est?.quota ? ` Zajęte: ${MB(est.usage || 0)} MB z ok. ${MB(est.quota)} MB.` : "");
  } catch { /* zostaje komunikat domyślny */ }
  refreshQuizSettings();
  fillBackupTarget(); refreshBackupStatus();
  $("pref-fullscreen").checked = S.fullscreenPref;
  $("pref-wake").checked = S.wakePref;
  $("persist-status").textContent = text;
  $("install-hint").textContent = isStandalone() ? "Uruchomiono jako zainstalowana aplikacja." : "Instalacja: w Chrome menu ⋮ → „Zainstaluj aplikację” (albo przycisk „Zainstaluj” na ekranie biblioteki, jeśli się pojawił). Wymaga adresu https."; 
  $("persist-request").classList.toggle("hidden", persisted || !navigator.storage?.persist);
  const m = dict.state.krumeto.meta;
  $("about-text").textContent = `REUP ${APP_VERSION} — Read English. Understand Polish. Dane i tłumaczenia są przechowywane i wyszukiwane lokalnie na tym urządzeniu; aplikacja nie wysyła zapytań do żadnych serwerów (odnośniki „Wiktionary ↗” otwierają zewnętrzną stronę tylko po dotknięciu). Słownik EN→PL: ${m?.name || "Krumeto"}${m?.license ? ` (${m.license})` : ""}.`;
}

export async function loadLicenses() {
  const box = $("licenses");
  const m = dict.state.krumeto.meta;
  const parts = [
    `Słownik EN→PL: ${m?.name || "Krumeto"}${m?.url ? ` — ${m.url}` : ""}`,
    `Licencja: ${m?.license || "CC BY-SA 4.0"}${m?.licenseUrl ? ` — ${m.licenseUrl}` : ""}`,
    m?.attribution ? `Autorzy i źródła: ${m.attribution}` : "",
    `Zmiany: ${m?.modifications || "zredukowano do kierunku EN→PL; scalono duplikaty."} Zmodyfikowana baza jest udostępniana na tej samej licencji.`,
    "Linki „Wiktionary ↗” prowadzą do haseł w Wiktionary (CC BY-SA).",
    "Własna baza przykładów (own.json) — autor projektu.",
    "Biblioteki: epub.js, idb, JSZip — ich licencje znajdują się w pakietach npm."
  ].filter(Boolean);
  for (const [file, title] of [["krumeto-THIRD_PARTY_NOTICES.txt", "THIRD_PARTY_NOTICES"], ["krumeto-LICENSE-DATA.md", "LICENSE-DATA"]]) {
    try {
      const r = await fetch(new URL(`dictionary/${file}`, document.baseURI));
      const t = r.ok ? await r.text() : "";
      parts.push(t && !t.trimStart().startsWith("<") ? `\n--- ${title} ---\n${t.trim()}` : `\n--- ${title} ---\nBRAK PLIKU (${file}). Dodaj go do data-source/krumeto/ i przebuduj słownik.`);
    } catch { parts.push(`\n--- ${title} ---\nNie udało się wczytać (${file}).`); }
  }
  box.textContent = parts.join("\n");
}

export async function openSettings() {
  $("settings-sheet").classList.remove("hidden");
  openLayer("settings", hideSettings);
  fillBackupTarget(); refreshBackupStatus();
  refreshQuizSettings();                 // od razu (bez mignięcia nieaktualnej liczby słówek); reszta ustawień odświeża się asynchronicznie
  await refreshSettings();
}

export const hideSettings = () => $("settings-sheet").classList.add("hidden");

export const closeSettings = () => { hideSettings(); closeLayer("settings"); };
