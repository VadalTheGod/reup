// Środowisko aplikacji: wersja, zapytania o dotyk i słownik (jedna instancja).
import { createDictionary } from "./dictionary.js";

export const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev";

export const touchQuery = window.matchMedia("(pointer: coarse)");

export const dict = createDictionary({ baseUrl: new URL("dictionary/", document.baseURI).href });
