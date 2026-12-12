// Czyste funkcje tekstowe (bez DOM i bez zależności) — testowane w tests/unit.

/** Sprowadza słowo do klucza słownikowego: małe litery, bez interpunkcji na brzegach. */
export function normalizeWord(raw) {
  const s = String(raw ?? "")
    .normalize("NFC")
    .replace(/[’‘`]/g, "'")
    .toLocaleLowerCase("en-US")
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  return /^\p{L}[\p{L}'-]*$/u.test(s) ? s : "";
}

// ---- formy nieregularne ----
// Czasowniki: „podstawa: forma1 forma2 …” (czas przeszły, imiesłów, formy -ing/-s liczy reguła).
const IRREGULAR_VERBS = `
be: am is are was were been being | have: has had having | do: does did done doing | go: went gone goes
arise: arose arisen | awake: awoke awoken | bear: bore borne born | beat: beaten | become: became | begin: began begun
bend: bent | bet: bet | bind: bound | bite: bit bitten | bleed: bled | blow: blew blown | break: broke broken | breed: bred
bring: brought | build: built | burn: burnt | burst: burst | buy: bought | cast: cast | catch: caught | choose: chose chosen
cling: clung | come: came | cost: cost | creep: crept | cut: cut | deal: dealt | dig: dug | draw: drew drawn | dream: dreamt
drink: drank drunk | drive: drove driven | eat: ate eaten | fall: fell fallen | feed: fed | feel: felt | fight: fought
find: found | flee: fled | fling: flung | fly: flew flown | forbid: forbade forbidden | forget: forgot forgotten
forgive: forgave forgiven | freeze: froze frozen | get: got gotten | give: gave given | grind: ground | grow: grew grown
hang: hung | hear: heard | hide: hid hidden | hit: hit | hold: held | hurt: hurt | keep: kept | kneel: knelt | know: knew known
lay: laid | lead: led | lean: leant | leap: leapt | learn: learnt | leave: left | lend: lent | let: let | lie: lay lain
light: lit | lose: lost | make: made | mean: meant | meet: met | mistake: mistook mistaken | overcome: overcame | pay: paid
put: put | quit: quit | read: read | ride: rode ridden | ring: rang rung | rise: rose risen | run: ran | say: said
see: saw seen | seek: sought | sell: sold | send: sent | set: set | shake: shook shaken | shed: shed | shine: shone
shoot: shot | show: showed shown | shrink: shrank shrunk | shut: shut | sing: sang sung | sink: sank sunk | sit: sat
sleep: slept | slide: slid | sling: slung | speak: spoke spoken | speed: sped | spend: spent | spin: spun | spit: spat
split: split | spread: spread | spring: sprang sprung | stand: stood | steal: stole stolen | stick: stuck | sting: stung
stink: stank stunk | strike: struck stricken | swear: swore sworn | sweep: swept | swim: swam swum | swing: swung
take: took taken | teach: taught | tear: tore torn | tell: told | think: thought | throw: threw thrown | thrust: thrust
understand: understood | undo: undid undone | wake: woke woken | wear: wore worn | weave: wove woven | weep: wept
win: won | wind: wound | withdraw: withdrew withdrawn | write: wrote written | can: could | will: would | shall: should
`;
// Rzeczowniki i przymiotniki o formach nieregularnych: forma → [podstawa, wymagane części mowy]
const IRREGULAR_OTHER = {
  men: ["man", ["noun"]], women: ["woman", ["noun"]], children: ["child", ["noun"]], people: ["person", ["noun"]],
  feet: ["foot", ["noun"]], teeth: ["tooth", ["noun"]], mice: ["mouse", ["noun"]], geese: ["goose", ["noun"]], lice: ["louse", ["noun"]],
  oxen: ["ox", ["noun"]], wives: ["wife", ["noun"]], lives: ["life", ["noun"]], knives: ["knife", ["noun"]], leaves: ["leaf", ["noun"]],
  loaves: ["loaf", ["noun"]], halves: ["half", ["noun"]], selves: ["self", ["noun"]], shelves: ["shelf", ["noun"]], thieves: ["thief", ["noun"]],
  wolves: ["wolf", ["noun"]], calves: ["calf", ["noun"]], elves: ["elf", ["noun"]], criteria: ["criterion", ["noun"]],
  phenomena: ["phenomenon", ["noun"]], analyses: ["analysis", ["noun"]], crises: ["crisis", ["noun"]], theses: ["thesis", ["noun"]],
  hypotheses: ["hypothesis", ["noun"]], media: ["medium", ["noun"]], cacti: ["cactus", ["noun"]], fungi: ["fungus", ["noun"]],
  nuclei: ["nucleus", ["noun"]], radii: ["radius", ["noun"]], stimuli: ["stimulus", ["noun"]], appendices: ["appendix", ["noun"]],
  indices: ["index", ["noun"]], vertices: ["vertex", ["noun"]],
  better: ["good", ["adj", "adv"]], best: ["good", ["adj", "adv"]], worse: ["bad", ["adj", "adv"]], worst: ["bad", ["adj", "adv"]],
  further: ["far", ["adj", "adv"]], farther: ["far", ["adj", "adv"]], furthest: ["far", ["adj", "adv"]], farthest: ["far", ["adj", "adv"]],
  elder: ["old", ["adj"]], eldest: ["old", ["adj"]], less: ["little", ["adj", "adv"]], least: ["little", ["adj", "adv"]]
};
export const VERB_FORMS = new Map();   // forma → [podstawy]
for (const group of IRREGULAR_VERBS.split(/[|\n]/)) {
  if (!group.trim()) continue;
  const parts = group.split(":").map((x) => x.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error(`Błędny wpis czasownika nieregularnego: „${group.trim()}”`);
  const [base, forms] = parts;
  for (const f of forms.split(/\s+/)) { if (!VERB_FORMS.has(f)) VERB_FORMS.set(f, []); VERB_FORMS.get(f).push(base); }
}
const CONTRACTIONS = { "can't": "can", "won't": "will", "shan't": "shall", "ain't": "be" };

const VOWELS = "aeiou";
const isDouble = (s) => s.length > 2 && s.at(-1) === s.at(-2) && !VOWELS.includes(s.at(-1));
const V = ["verb"], NV = ["noun", "verb"], ADJ_ADV = ["adj", "adv"];

/**
 * Możliwe formy podstawowe słowa: [{ lemma, pos, kind }]. `pos` = części mowy, jakie musi mieć hasło,
 * żeby dopasowanie miało sens (np. końcówka -ed → tylko czasownik); null = bez ograniczenia.
 * `fallback: true` = reguła stopniowania/przysłówka — używana tylko, gdy słowa nie ma wprost w słowniku.
 * Lista jest tylko propozycją — dopasowanie wymaga istnienia hasła w słowniku i zgodnej części mowy.
 */
export function analyze(raw) {
  const w0 = normalizeWord(raw);
  if (!w0) return [];
  const out = [], seen = new Set([w0]);
  const add = (lemma, pos, kind) => { if (lemma && lemma.length > 1 && !seen.has(lemma)) { seen.add(lemma); out.push({ lemma, pos, kind, fallback: ["er", "est", "ly"].includes(kind) }); } };

  for (const b of VERB_FORMS.get(w0) || []) add(b, V, "irregular");
  if (IRREGULAR_OTHER[w0]) add(IRREGULAR_OTHER[w0][0], IRREGULAR_OTHER[w0][1], "irregular");
  if (CONTRACTIONS[w0]) add(CONTRACTIONS[w0], V, "clitic");

  let w = w0;
  const clitic = w.match(/^(.+?)(?:'s|s'|'ll|'re|'ve|'d|'m)$/);
  if (clitic) { w = clitic[1]; add(w, null, "clitic"); }
  else if (/n't$/.test(w)) { w = w.slice(0, -3); add(w, V, "clitic"); }
  if (w !== w0) { for (const b of VERB_FORMS.get(w) || []) add(b, V, "irregular"); }

  // liczba mnoga rzeczowników / 3. os. czasowników
  if (/ies$/.test(w) && w.length > 4) add(w.slice(0, -3) + "y", NV, "s");
  if (/ves$/.test(w) && w.length > 4) { add(w.slice(0, -3) + "f", ["noun"], "s"); add(w.slice(0, -3) + "fe", ["noun"], "s"); }
  if (/(?:ss|x|ch|sh|z|o)es$/.test(w)) add(w.slice(0, -2), NV, "s");
  if (/s$/.test(w) && !/(?:ss|us|is)$/.test(w) && w.length > 3) add(w.slice(0, -1), NV, "s");
  // czas przeszły / imiesłów -ed
  if (/ied$/.test(w) && w.length > 4) add(w.slice(0, -3) + "y", V, "ed");
  if (/ed$/.test(w) && w.length > 3) { const st = w.slice(0, -2); add(st, V, "ed"); if (isDouble(st)) add(st.slice(0, -1), V, "ed"); add(w.slice(0, -1), V, "ed"); }
  // -ing
  if (/ying$/.test(w) && w.length > 4) add(w.slice(0, -4) + "ie", V, "ing");
  if (/ing$/.test(w) && w.length > 4) { const st = w.slice(0, -3); add(st, V, "ing"); if (isDouble(st)) add(st.slice(0, -1), V, "ing"); add(st + "e", V, "ing"); }
  // stopień wyższy / najwyższy
  if (/ier$/.test(w) && w.length > 4) add(w.slice(0, -3) + "y", ADJ_ADV, "er");
  if (/iest$/.test(w) && w.length > 5) add(w.slice(0, -4) + "y", ADJ_ADV, "est");
  if (/er$/.test(w) && w.length > 3) { const st = w.slice(0, -2); add(st, ADJ_ADV, "er"); if (isDouble(st)) add(st.slice(0, -1), ADJ_ADV, "er"); add(w.slice(0, -1), ADJ_ADV, "er"); }
  if (/est$/.test(w) && w.length > 4) { const st = w.slice(0, -3); add(st, ADJ_ADV, "est"); if (isDouble(st)) add(st.slice(0, -1), ADJ_ADV, "est"); add(w.slice(0, -2), ADJ_ADV, "est"); }
  // przysłówki od przymiotników: happily, basically, accidentally, suitably, simply, gently, quickly
  if (/ily$/.test(w) && w.length > 4) add(w.slice(0, -3) + "y", ["adj"], "ly");
  if (/ically$/.test(w) && w.length > 6) add(w.slice(0, -4), ["adj"], "ly");
  if (/[bdgkptz]ly$/.test(w) && w.length > 4) add(w.slice(0, -1) + "e", ["adj"], "ly");
  if (/ly$/.test(w) && w.length > 4) add(w.slice(0, -2), ["adj"], "ly");
  return out;
}

/** Rodzaje dopasowań odmiany (inflekcji). Pozostałe („ly”, „clitic”) to słowotwórstwo i skróty. Gdy słownik ma prawdziwe formy, inflekcje bierzemy z danych, nie z reguł. */
export const INFLECTIONAL_KINDS = new Set(["irregular", "s", "ed", "ing", "er", "est"]);

/** Lista [forma, ...możliwe formy podstawowe] — bez sprawdzania części mowy (do prostych zastosowań i testów). */
export function candidates(raw) {
  const w0 = normalizeWord(raw);
  return w0 ? [w0, ...analyze(w0).map((a) => a.lemma)] : [];
}

/** Wyznacza słowo wokół pozycji `offset` w tekście. Zwraca {word,start,end} lub null. */
export function wordAt(text, offset) {
  if (typeof text !== "string" || !text) return null;
  const isW = (ch) => !!ch && /[\p{L}'’-]/u.test(ch);
  let i = Math.max(0, Math.min(offset, text.length));
  if (!isW(text[i]) && isW(text[i - 1])) i -= 1;      // kursor tuż za słowem
  if (!isW(text[i])) return null;
  let start = i, end = i + 1;
  while (start > 0 && isW(text[start - 1])) start--;
  while (end < text.length && isW(text[end])) end++;
  const word = normalizeWord(text.slice(start, end));
  return word ? { word, start, end } : null;
}

/** Zdanie zawierające pozycję `offset` (przycięte do `max` znaków). */
export function sentenceAround(text, offset, max = 200) {
  if (typeof text !== "string" || !text) return "";
  const before = text.slice(0, offset);
  const after = text.slice(offset);
  const s = Math.max(before.lastIndexOf(". "), before.lastIndexOf("! "), before.lastIndexOf("? "), before.lastIndexOf("\n"));
  const m = after.search(/[.!?…](?:\s|$)/);
  let sentence = text.slice(s < 0 ? 0 : s + 2, m < 0 ? text.length : offset + m + 1).replace(/\s+/g, " ").trim();
  if (sentence.length > max) {
    const rel = Math.max(0, offset - (s < 0 ? 0 : s + 2));
    const from = Math.max(0, rel - Math.floor(max / 2));
    sentence = (from > 0 ? "…" : "") + sentence.slice(from, from + max) + "…";
  }
  return sentence;
}
