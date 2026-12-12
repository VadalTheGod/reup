// Wygląd: motyw, krój, interlinia, marginesy, rozmiar. Czyste funkcje (testowane) — DOM obsługuje main.js.
export const THEMES = [
  { id: "auto", label: "Auto" }, { id: "light", label: "Jasny" }, { id: "sepia", label: "Sepia" },
  { id: "dark", label: "Ciemny" }, { id: "black", label: "Czarny" }
];
export const FONTS = {
  serif: { label: "Szeryfowy", stack: 'Georgia, "Noto Serif", "Times New Roman", serif' },
  sans: { label: "Bezszeryfowy", stack: 'Roboto, "Noto Sans", "Segoe UI", system-ui, Arial, sans-serif' }
};
export const LINE_HEIGHTS = { tight: { label: "Ciasna", value: 1.55 }, normal: { label: "Normalna", value: 1.8 }, loose: { label: "Luźna", value: 2.05 } };
export const MARGINS = { narrow: { label: "Wąskie", px: 0 }, medium: { label: "Średnie", px: 14 }, wide: { label: "Szerokie", px: 32 } };
export const SIZE_MIN = 70, SIZE_MAX = 180, SIZE_STEP = 10;
export const DEFAULT_APPEARANCE = Object.freeze({ theme: "auto", font: "serif", lineHeight: "normal", margin: "narrow", size: 100 });

/** Kolor paska przeglądarki (meta theme-color) dla rozwiązanego motywu. */
export const THEME_COLORS = { light: "#2f5d46", sepia: "#f1e7d0", dark: "#16181a", black: "#000000" };

/** Odrzuca nieznane wartości (np. z uszkodzonej kopii) — zostają domyślne. */
export function normalizeAppearance(raw) {
  const a = { ...DEFAULT_APPEARANCE };
  if (raw && typeof raw === "object") {
    if (THEMES.some((t) => t.id === raw.theme)) a.theme = raw.theme;
    if (raw.font in FONTS) a.font = raw.font;
    if (raw.lineHeight in LINE_HEIGHTS) a.lineHeight = raw.lineHeight;
    if (raw.margin in MARGINS) a.margin = raw.margin;
    if (Number.isFinite(raw.size)) a.size = clampSize(raw.size);
  }
  return a;
}
export const clampSize = (n) => Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(n / SIZE_STEP) * SIZE_STEP));

/** „auto” → jasny albo ciemny wg ustawienia systemu; pozostałe bez zmian. */
export const resolveTheme = (theme, prefersDark) => (theme === "auto" ? (prefersDark ? "dark" : "light") : theme);

/** CSS wstrzykiwany do dokumentu książki (iframe). Kolory pochodzą z bieżącego motywu aplikacji. */
export function readerCss(a, resolved, colors) {
  const f = FONTS[a.font].stack, lh = LINE_HEIGHTS[a.lineHeight].value;
  const dark = resolved !== "light";           // w motywach innych niż jasny wymuszamy kolory także na elementach potomnych
  return [
    `html,body{background:${colors.bg}!important;color:${colors.ink}!important;font-family:${f}!important;line-height:${lh}!important}`,
    `body *{font-family:inherit!important}`,
    `p,li,blockquote,div,dd,dt,td{line-height:inherit!important}`,
    `a{color:${colors.link}!important}`,
    `p{margin:0 0 1em!important}`,
    dark ? `body *:not(img):not(svg){color:inherit!important;background-color:transparent!important}` : ""
  ].filter(Boolean).join("\n");
}
