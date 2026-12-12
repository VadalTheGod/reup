// ATRAPA biblioteki `idb` (tylko do testu dymnego): cienka nakładka na natywne IndexedDB
// z podzbiorem API używanym przez src/db.js. Nie jest prawdziwym `idb`.
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const cursorFrom = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result ? wrapCursor(req.result, req) : null); req.onerror = () => rej(req.error); });
const wrapCursor = (c, req) => ({ get value() { return c.value; }, update: (v) => wrap(c.update(v)), continue: () => { const p = cursorFrom(req); c.continue(); return p; } });
const wrapStore = (s) => ({
  get: (k) => wrap(s.get(k)), put: (v) => wrap(s.put(v)), delete: (k) => wrap(s.delete(k)), getAll: () => wrap(s.getAll()),
  openCursor: () => cursorFrom(s.openCursor())
});
const wrapTx = (tx) => ({
  objectStore: (n) => wrapStore(tx.objectStore(n)),
  get store() { return wrapStore(tx.objectStore(tx.objectStoreNames[0])); },
  done: new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); })
});
const wrapDb = (db) => ({
  createObjectStore: (n, o) => db.createObjectStore(n, o),
  transaction: (names, mode) => wrapTx(db.transaction(names, mode)),
  get version() { return db.version; }, get objectStoreNames() { return db.objectStoreNames; },
  count: (s) => wrap(db.transaction(s).objectStore(s).count()),
  get: (s, k) => wrap(db.transaction(s).objectStore(s).get(k)),
  getAll: (s) => wrap(db.transaction(s).objectStore(s).getAll()),
  put: (s, v) => wrap(db.transaction(s, "readwrite").objectStore(s).put(v)),
  delete: (s, k) => wrap(db.transaction(s, "readwrite").objectStore(s).delete(k))
});
export function openDB(name, version, { upgrade } = {}) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = (e) => { upgrade?.(wrapDb(req.result), e.oldVersion, e.newVersion, wrapTx(req.transaction)); };
    req.onsuccess = () => resolve(wrapDb(req.result));
    req.onerror = () => reject(req.error);
  });
}
