// Pomocnicze funkcje DOM: skrót $, el(), komunikaty (toast), tekst bezpieczny.
import { S } from "./state.js";

export const $ = (id) => document.getElementById(id);

/** Haczyki, którymi wyższe moduły podłączają się do niskopoziomowych (bez cyklicznych importów). */
export const hooks = { onError: null, afterLibraryRender: null };

/* ---------- pomocnicze ---------- */
export function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.classList.toggle("error", isError);
  if (isError) hooks.onError?.("komunikat", message);
  el.classList.remove("hidden");
  clearTimeout(S.toastTimer);
  S.toastTimer = setTimeout(() => el.classList.add("hidden"), 3500);
}

export const safeText = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };
