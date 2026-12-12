// Biblioteka: odciski plików, import, lista książek.
import * as store from "./db.js";
import { sha256Hex } from "./hash.js";
import ePub from "epubjs";
import { progressPatch } from "./backup.js";
import { S } from "./state.js";
import { extractCover } from "./covers.js";
import { $, hooks, makeId, safeText, toast } from "./dom.js";
import { startReading } from "./gate.js";

/** Uzupełnia odciski książek dodanych w starszych wersjach (jednorazowo, w tle). */
export function ensureHashes() {
  if (S.hashing) return S.hashing;
  S.hashing = (async () => {
    for (const b of await store.listBooks()) {
      if (b.hash) continue;
      const data = await store.getBookData(b.id);
      if (data) await store.updateBook(b.id, { hash: await sha256Hex(data) });
    }
  })().finally(() => { S.hashing = null; });
  return S.hashing;
}

export const getPending = () => store.getSetting("pending", {});

export const setPending = (map) => store.setSetting("pending", map);

/* ---------- biblioteka ---------- */
export async function renderLibrary() {
  const [books, covers] = await Promise.all([store.listBooks(), store.getCovers().catch(() => new Map())]);
  const grid = $("book-grid");
  grid.innerHTML = "";
  for (const u of S.coverUrls) URL.revokeObjectURL(u);
  S.coverUrls = [];
  $("library-count").textContent = books.length ? `${books.length} ${books.length === 1 ? "książka" : books.length < 5 ? "książki" : "książek"}` : "Twoje książki pojawią się tutaj.";
  $("empty-state").classList.toggle("hidden", books.length > 0);
  for (const book of books.sort((a, b) => b.addedAt - a.addedAt)) {
    const progress = Math.max(0, Math.min(100, Number(book.progress || 0)));
    const title = safeText(book.title || "Bez tytułu"), author = safeText(book.author || "Nieznany autor");
    let coverHtml;
    const blob = covers.get(book.id);
    if (blob) {
      const url = URL.createObjectURL(blob);
      S.coverUrls.push(url);
      coverHtml = `<div class="cover has-image"><img class="cover-img" alt="Okładka: ${title}" src="${url}"></div>`;
    } else {
      coverHtml = `<div class="cover" style="background:${book.coverColor || "#dce4d8"};color:${book.coverInk || "#2e4837"}"><div class="cover-mark">EPUB · REUP</div><div><div class="cover-title">${title}</div><div class="cover-author">${author}</div></div></div>`;
    }
    const card = document.createElement("article");
    card.className = "book-card";
    card.dataset.bookId = book.id;
    card.innerHTML = `${coverHtml}<div class="book-info"><div class="book-title">${title}</div><div class="book-author">${author}</div><div class="book-progress"><span style="width:${progress}%"></span></div><div class="book-card-actions"><span class="progress-text">${progress ? `${Math.round(progress)}% przeczytano` : "Jeszcze nieczytana"}</span><button class="delete-book">Usuń</button></div></div>`;
    card.querySelector(".cover").addEventListener("click", () => startReading(book.id));
    card.querySelector(".book-title").addEventListener("click", () => startReading(book.id));
    card.querySelector(".delete-book").addEventListener("click", async (event) => {
      event.stopPropagation();
      if (!confirm(`Usunąć „${book.title || "Bez tytułu"}” z biblioteki?`)) return;
      await store.deleteBook(book.id);
      await renderLibrary();
      toast("Usunięto książkę z biblioteki.");
    });
    grid.append(card);
  }
  hooks.afterLibraryRender?.();
}

/**
 * Dodaje książkę z danych binarnych. Duplikaty (ten sam odcisk SHA-256) są niedozwolone.
 * Jeśli czeka zapisany postęp tej książki (z kopii lekkiej), zostaje jej przypisany.
 */
export async function addBookFromBuffer(buf, fileName, size) {
  const hash = await sha256Hex(buf);
  await ensureHashes();
  if ((await store.listBooks()).some((b) => b.hash === hash)) return { status: "duplicate", hash };
  let parsed;
  try {
    parsed = ePub(buf.slice(0));
    await parsed.ready;
    const metadata = await parsed.loaded.metadata;
    const cover = await extractCover(parsed);
    const meta = {
      id: makeId(), hash, fileName, size,
      title: metadata.title || fileName.replace(/\.epub$/i, ""),
      author: metadata.creator || "Nieznany autor",
      addedAt: Date.now(), progress: 0, cfi: null, locations: null, updatedAt: 0,
      coverColor: ["#dce4d8", "#e8d9c7", "#d9e2e7", "#e8d9df", "#e6e3c9"][Math.floor(Math.random() * 5)],
      coverInk: "#2e4837"
    };
    const pending = await getPending();
    const restored = !!pending[hash];
    if (restored) { Object.assign(meta, progressPatch(pending[hash])); delete pending[hash]; }
    await store.addBook(meta, buf, cover);
    if (restored) await setPending(pending);
    return { status: "added", id: meta.id, hash, restored };
  } finally {
    try { parsed?.destroy(); } catch { /* ignoruj */ }
  }
}

export async function importBook(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".epub") && file.type !== "application/epub+zip") {
    toast("Wybierz plik w formacie EPUB.", true); return;
  }
  try {
    const r = await addBookFromBuffer(await file.arrayBuffer(), file.name, file.size);
    if (r.status === "duplicate") { toast("Ta książka jest już w bibliotece."); return; }
    await renderLibrary();
    toast(r.restored ? "Dodano książkę. Przywrócono zapisany postęp." : "Dodano książkę do biblioteki.");
  } catch (error) {
    console.error(error);
    if (error?.name === "QuotaExceededError") toast("Brak miejsca na urządzeniu.", true);
    else toast("Nie udało się otworzyć książki. Sprawdź, czy plik EPUB jest poprawny.", true);
  }
}
