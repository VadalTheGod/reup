// Okładki: wyciąganie i zmniejszanie miniatur.

/* ---------- okładki ---------- */
/** Zmniejsza okładkę do miniatury (oszczędność miejsca); w razie problemu zwraca oryginał, jeśli jest mały. */
async function shrinkImage(blob, maxSide = 360) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * k)); canvas.height = Math.max(1, Math.round(bmp.height * k));
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    return await new Promise((res) => canvas.toBlob((b2) => res(b2 || blob), "image/jpeg", 0.82));
  } catch { return blob.size < 300_000 ? blob : null; }
}

export async function extractCover(book) {
  try {
    const url = await book.coverUrl();
    if (!url) return null;
    const blob = await (await fetch(url)).blob();
    return blob.size ? await shrinkImage(blob) : null;
  } catch { return null; }                       // brak okładki to nie błąd — pokażemy kolorową okładkę zastępczą
}
