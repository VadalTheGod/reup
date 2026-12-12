// Lokalne przechowywanie (IndexedDB przez `idb`).
// Schemat v4:  books (metadane, w tym odcisk SHA-256) · files (dane EPUB osobno, by zapis pozycji nie przepisywał książki)
//              covers (miniatury okładek) · settings · hardWords (lista trudnych słówek, klucz: hasło)
import { openDB } from "idb";

export const DB_NAME = "czytnik-epub-db";
export const DB_VERSION = 4;

export const dbPromise = openDB(DB_NAME, DB_VERSION, {
  async upgrade(db, oldVersion, _newVersion, tx) {
    if (oldVersion < 1) {
      db.createObjectStore("books", { keyPath: "id" });
      db.createObjectStore("settings", { keyPath: "key" });
    }
    if (oldVersion < 2) {
      db.createObjectStore("files", { keyPath: "id" });
      if (oldVersion === 1) {
        // migracja z v0.1: dane EPUB były w rekordzie książki
        let cursor = await tx.objectStore("books").openCursor();
        while (cursor) {
          const rec = cursor.value;
          if (rec.data) {
            await tx.objectStore("files").put({ id: rec.id, data: rec.data });
            delete rec.data;
            await cursor.update(rec);
          }
          cursor = await cursor.continue();
        }
      }
    }
    if (oldVersion < 3) db.createObjectStore("covers", { keyPath: "id" });
    if (oldVersion < 4) db.createObjectStore("hardWords", { keyPath: "lemma" });
  }
});

export async function listBooks() { return (await dbPromise).getAll("books"); }
export async function getBook(id) { return (await dbPromise).get("books", id); }
export async function getBookData(id) { return (await (await dbPromise).get("files", id))?.data; }

export async function addBook(meta, data, cover = null) {
  const db = await dbPromise;
  const tx = db.transaction(["books", "files", "covers"], "readwrite");
  const ops = [tx.objectStore("books").put({ ...meta, hasCover: !!cover }), tx.objectStore("files").put({ id: meta.id, data }), tx.done];
  if (cover) ops.push(tx.objectStore("covers").put({ id: meta.id, blob: cover }));
  await Promise.all(ops);
}

export async function putCover(id, blob) {
  const db = await dbPromise;
  const tx = db.transaction(["books", "covers"], "readwrite");
  const rec = await tx.objectStore("books").get(id);
  if (rec) { await tx.objectStore("covers").put({ id, blob }); await tx.objectStore("books").put({ ...rec, hasCover: true }); }
  await tx.done;
}

/** Wszystkie okładki naraz: Map(id → Blob). */
export async function getCovers() {
  const all = await (await dbPromise).getAll("covers");
  return new Map(all.map((c) => [c.id, c.blob]));
}

/** Aktualizuje tylko metadane (np. pozycję czytania) — dane EPUB nie są ruszane. */
export async function updateBook(id, patch) {
  const db = await dbPromise;
  const tx = db.transaction("books", "readwrite");
  const rec = await tx.store.get(id);
  if (rec) await tx.store.put({ ...rec, ...patch });
  await tx.done;
  return !!rec;
}

export async function deleteBook(id) {
  const db = await dbPromise;
  const tx = db.transaction(["books", "files", "covers"], "readwrite");
  await Promise.all([tx.objectStore("books").delete(id), tx.objectStore("files").delete(id), tx.objectStore("covers").delete(id), tx.done]);
}

export async function getSetting(key, fallback) { const r = await (await dbPromise).get("settings", key); return r ? r.value : fallback; }
export async function setSetting(key, value) { await (await dbPromise).put("settings", { key, value }); }

/** Liczniki do ekranu diagnostycznego: tylko liczby rekordów, bez treści. */
export async function dbStats() {
  const db = await dbPromise;
  const count = async (s) => (db.objectStoreNames?.contains?.(s) === false ? 0 : db.count(s));
  return { version: db.version, books: await count("books"), files: await count("files"), covers: await count("covers"), hardWords: await count("hardWords") };
}

/* ---------- trudne słówka ---------- */
export async function listHardWords() { return (await dbPromise).getAll("hardWords"); }
export async function putHardWord(word) { await (await dbPromise).put("hardWords", word); }
export async function deleteHardWord(lemma) { await (await dbPromise).delete("hardWords", lemma); }
export async function putHardWords(words) {
  const db = await dbPromise;
  const tx = db.transaction("hardWords", "readwrite");
  await Promise.all([...words.map((w) => tx.store.put(w)), tx.done]);
}
