// Spis treści i suwak postępu.
import { currentTocIndex } from "./toc.js";
import { S } from "./state.js";
import { $, el, toast } from "./dom.js";
import { closeLayer, openLayer } from "./layers.js";

/* ---------- spis treści i suwak postępu ---------- */
export const showToc = () => { renderToc(); $("toc-sheet").classList.remove("hidden"); openLayer("toc", hideToc); };

export const hideToc = () => $("toc-sheet").classList.add("hidden");

export const closeToc = () => { hideToc(); closeLayer("toc"); };

function renderToc() {
  const list = $("toc-list");
  $("toc-empty").classList.toggle("hidden", S.tocFlat.length > 0);
  list.replaceChildren(...S.tocFlat.map((item, i) => {
    const li = el("li");
    const b = el("button", "", item.label);
    b.type = "button"; b.style.paddingLeft = `${6 + item.level * 18}px`;
    if (i === S.tocIndex) b.setAttribute("aria-current", "true");
    b.addEventListener("click", async () => {
      closeToc();
      try { await S.rendition?.display(item.href); } catch (e) { console.warn(e); toast("Nie udało się przejść do tego rozdziału.", true); }
    });
    li.append(b);
    return li;
  }));
  list.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "center" });
}

export function updateChapter(location) {
  if (!S.tocFlat.length || location?.start?.index == null) S.tocIndex = -1;
  else S.tocIndex = currentTocIndex(S.tocFlat, location.start.index, S.spineIndexOf);
  const title = S.currentBookRecord?.title || "";
  const chapter = S.tocFlat[S.tocIndex]?.label;
  $("topbar-chapter").textContent = chapter && chapter !== title ? `${title} · ${chapter}` : title;
}

export async function jumpToPercent(percent) {
  if (!S.bookObject || !S.rendition) return;
  try {
    const locations = S.bookObject.locations?.length?.() || 0, sections = S.bookObject.spine?.length || 1;
    // Lokalizacje epub.js (po ok. 1600 znaków) przydają się tylko wtedy, gdy są drobniejsze niż rozdziały. Gdy jeszcze się liczą albo
    // jest ich mniej niż sekcji (bardzo krótka książka: np. jedna lokalizacja = „początek”), skaczemy do początku odpowiedniej sekcji.
    if (locations > sections) await S.rendition.display(S.bookObject.locations.cfiFromPercentage(percent / 100));
    else {
      const item = S.bookObject.spine.get(Math.min(sections - 1, Math.floor((percent / 100) * sections)));
      await S.rendition.display(item?.href);
    }
  } catch (e) { console.warn(e); toast("Nie udało się przejść do tego miejsca.", true); }
}
