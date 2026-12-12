// Wygląd: motyw, krój, interlinia, marginesy, rozmiar tekstu.
import { resolveTheme, THEME_COLORS, readerCss, MARGINS, normalizeAppearance, THEMES, FONTS, LINE_HEIGHTS } from "./appearance.js";
import * as store from "./db.js";
import { S } from "./state.js";
import { $, el } from "./dom.js";
import { closeLayer, openLayer } from "./layers.js";

/* ---------- wygląd: motyw, krój, interlinia, marginesy, rozmiar ---------- */
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

const resolvedTheme = () => resolveTheme(S.appearance.theme, darkQuery.matches);

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function applyTheme() {
  const t = resolvedTheme();
  document.documentElement.setAttribute("data-theme", t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[t]);
  try { localStorage.setItem("reup-theme", S.appearance.theme); } catch { /* tryb prywatny */ }
}

/** CSS książki (kolory z bieżącego motywu aplikacji) wstrzykiwany do jednego dokumentu iframe. */
export function styleBookDoc(doc) {
  if (!doc?.head) return;
  let st = doc.getElementById("reup-style");
  if (!st) { st = doc.createElement("style"); st.id = "reup-style"; doc.head.append(st); }
  st.textContent = readerCss(S.appearance, resolvedTheme(), { bg: cssVar("--reader-bg"), ink: cssVar("--reader-ink"), link: cssVar("--reader-link") });
}

export function applyAppearance({ resize = false } = {}) {
  applyTheme();
  document.documentElement.style.setProperty("--reader-pad", `${MARGINS[S.appearance.margin].px}px`);
  if (S.rendition) {
    S.rendition.themes.fontSize(`${S.appearance.size}%`);
    for (const c of S.rendition.getContents?.() || []) styleBookDoc(c.document);
    if (resize) requestAnimationFrame(() => S.rendition?.resize?.());       // zmiana marginesów zmienia szerokość kolumny
  }
  $("size-label").textContent = `${S.appearance.size}%`;
  renderSegs();
}

async function saveAppearance() { try { await store.setSetting("appearance", S.appearance); } catch (e) { console.warn("Zapis wyglądu", e); } }

export function setAppearance(patch, opts) {
  S.appearance = normalizeAppearance({ ...S.appearance, ...patch });
  applyAppearance(opts);
  saveAppearance();
}

darkQuery.addEventListener?.("change", () => { if (S.appearance.theme === "auto") applyAppearance(); });

function renderSegs() {
  const segs = [
    ["seg-theme", THEMES.map((t) => [t.id, t.label]), "theme"],
    ["seg-font", Object.entries(FONTS).map(([k, v]) => [k, v.label]), "font"],
    ["seg-lh", Object.entries(LINE_HEIGHTS).map(([k, v]) => [k, v.label]), "lineHeight"],
    ["seg-margin", Object.entries(MARGINS).map(([k, v]) => [k, v.label]), "margin"]
  ];
  for (const [id, options, key] of segs) {
    const box = $(id);
    box.replaceChildren(...options.map(([value, label]) => {
      const b = el("button", "", label);
      b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(S.appearance[key] === value));
      b.addEventListener("click", () => setAppearance({ [key]: value }, { resize: key === "margin" }));
      return b;
    }));
  }
}

export const showAppearance = () => { $("appearance-sheet").classList.remove("hidden"); openLayer("appearance", hideAppearance); };

export const hideAppearance = () => $("appearance-sheet").classList.add("hidden");

export const closeAppearance = () => { hideAppearance(); closeLayer("appearance"); };
