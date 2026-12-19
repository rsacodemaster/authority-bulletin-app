// Document language. The bulletin is written in Hebrew; for other languages the rendered HTML is localised by replacing every
// Hebrew text fragment with its translation from public/i18n/<lang>.json (the fragment list is public/i18n/catalog.json,
// produced by `npm run i18n:extract`). Names that come from the data (authorities, streets) stay as they are.
export type Lang = "he" | "en" | "ar" | "ru";
// English and Russian are paused until further notice (Hebrew and Arabic only); their catalogues stay in public/i18n.
export const LANGS: { code: Lang; label: string; dir: "rtl" | "ltr" }[] = [
  { code: "he", label: "עברית", dir: "rtl" },
  { code: "ar", label: "العربية", dir: "rtl" },
];

// The default is always Hebrew: the language is chosen per document (picker, or ?lang= for the PDF renderer) and is not remembered.
let chosen: Lang | null = null;
// Outside the PDF renderer a ?lang= in the address bar is not kept: it must not override the picker or survive a reload.
if (!new URLSearchParams(location.search).has("pdf") && new URLSearchParams(location.search).has("lang")) {
  const u = new URL(location.href); u.searchParams.delete("lang"); history.replaceState(null, "", u.pathname + u.search + u.hash);
}
export function currentLang(): Lang {
  const q = chosen ?? new URLSearchParams(location.search).get("lang") ?? "he";
  return LANGS.some((l) => l.code === q) ? (q as Lang) : "he";
}
export const setLang = (l: Lang) => { chosen = l; };
export const langDir = (l: Lang) => LANGS.find((x) => x.code === l)!.dir;

type AuthName = { he: string; en: string; ar: string; ru: string };
type Entry = { re: RegExp; re2: RegExp; map: Record<string, string>; nm: Map<string, string>; pre: RegExp | null; names: Map<string, string>; nre: RegExp | null; xre: RegExp | null; ore: RegExp };
const cache = new Map<Lang, Entry>();
const HEB = "א-ת";
const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Invisible marker (word joiner) that main.ts puts around the report's own authority name when the page is localised: it lets an
// authority name that is also an ordinary Hebrew word (רחובות, אזור, שדרות, גזר...) be translated as a name inside running text.
export const OWN = "\u2060";
// Authority names that are also ordinary Hebrew words used in the bulletin or its data (streets, zones, boulevards, sector, cluster, tower...).
// They are translated as a name only where the context is clearly a place name: the whole text of a cell/label, or the marked own name.
const AMBIGUOUS = new Set(["אזור", "שדרות", "גזר", "רחובות", "אשכול", "מגדל", "שפיר"]);
// Text between a tag and the next one that is made of one name only (isolates / spaces / the own-name marker are ignored).
const PAD = "[\\s\\u2066-\\u2069\\u200e\\u200f\\u2060]*";
async function load(lang: Lang): Promise<Entry> {
  const hit = cache.get(lang);
  if (hit) return hit;
  const map = (await (await fetch(`/i18n/${lang}.json`)).json()) as Record<string, string>;
  // One-letter fragments and regex leftovers would also match inside longer untranslated words: skip them.
  const keys = Object.keys(map).filter((k) => map[k] && (k.replace(/[^א-ת]/g, "").length >= 2 || /^[א-ת]־$/.test(k)) && (!/^[א-ת]{2}$/.test(k) || k === "על" || k === "כל") && !/\)\?|\?\)|\||\\/.test(k)).sort((a, b) => b.length - a.length);
  // A fragment that begins with a whole Hebrew word (2+ letters) must not start inside a longer Hebrew word (השנים is not "ה" + שנים), but it may
  // carry one Hebrew prefix letter (ה ו ב ל מ ש כ): the prefix is consumed ("ו" becomes "and"). A fragment that ends in a whole word must end there.
  // Fragments that end/begin in a one-letter prefix (היו ב, ל־) continue into inserted data.
  const head = (k: string) => (/^[א-ת]+/.exec(k)?.[0].length ?? 0) >= 2;
  const tail = (k: string) => (/[א-ת]+$/.exec(k)?.[0].length ?? 0) >= 2;
  const LB = `(?<![${HEB}][${HEB}])(?<![אגדזחטיךםןנסעףפץצקרת])`; // not inside a word; one prefix letter (ה ו ב ל מ ש כ) in front is allowed
  const STRICT = `(?<![${HEB}])`; // two-letter words (על, כל, כן) are never taken out of a longer word (העל)
  const body = (k: string) => `${esc(k)}${tail(k) ? `(?![${HEB}])` : ""}`;
  // Every fragment as written (longest first, so a long phrase that starts with a prefix-like letter wins), then the head-word fragments with one prefix.
  const LB1 = `(?<![${HEB}][${HEB}])(?<![אגדזחטיךםןנסעףפץצקרתו])`; // long pass: a leading "ו" is handled by the conjunction alternative
  const lb = (k: string, long: boolean) => (!head(k) ? (/^[א-ת]־/.test(k) ? STRICT : "") : /^[א-ת]{3}/.test(k) ? (long ? LB1 : LB) : STRICT);
  const build = (ks: string[], long: boolean) => new RegExp(`${ks.map((k) => `${lb(k, long)}${body(k)}`).join("|")}|(?<![${HEB}])${long ? "(ו)" : "(ו?[הבלמשכ]|ו)"}(?:${ks.filter((k) => head(k) && /^[א-ת]{3}/.test(k)).map(body).join("|")})`, "g");
  // Long fragments (whole sentences, notes) go first: they may contain names (צור הדסה) that must stay part of the sentence. Names of several
  // words are translated between the two passes, before the short fragments could take their words (בני ברק: "בני" = aged).
  const re = build(keys.filter((k) => k.length >= 25), true), re2 = build(keys.filter((k) => k.length < 25), false);
  const nm = new Map<string, string>(Object.entries((await (await fetch(`/i18n/names.${lang}.json`)).json().catch(() => ({}))) as Record<string, string>));
  // Authority names (from the DB): whole Hebrew names, optionally with a one-letter prefix (ב/ל/מ), optionally after ו.
  const list = ((await (await fetch("/api/authority-names")).json()) as AuthName[]).filter((n) => n[lang as "en" | "ar" | "ru"]);
  const names = new Map(list.map((n) => [n.he, n[lang as "en" | "ar" | "ru"]]));
  const sorted = (pred: (n: string) => boolean) => [...names.keys()].filter(pred).sort((a, b) => b.length - a.length).map(esc);
  const plain = sorted((n) => !AMBIGUOUS.has(n)), all = sorted(() => true);
  const nre = plain.length ? new RegExp(`(?<![${HEB}])((?:ו?[בלמ]|ו)?)(${plain.join("|")})(?![${HEB}])`, "g") : null;
  // Names of several words or with punctuation (בני ברק, עי"ש) are translated before the fragment catalogue, which would otherwise take their words ("בני" = aged).
  const multi = sorted((n) => !AMBIGUOUS.has(n) && /[\s"'״־-]/.test(n));
  const pre = multi.length ? new RegExp(`(?<![${HEB}])(${multi.join("|")})(?![${HEB}])`, "g") : null;
  // A cell, label or title whose whole text is a name (never a <th> column header: "אזור" there is the word, not the authority).
  const xre = all.length ? new RegExp(`(<(?!th[\\s>])[a-zA-Z][^>]*>)(${PAD})(${all.join("|")})(${PAD})(?=<)`, "g") : null;
  const ore = new RegExp(`${OWN}([^${OWN}]+)${OWN}`, "g");
  const entry: Entry = { re, re2, map, nm, pre, names, nre, xre, ore };
  cache.set(lang, entry);
  return entry;
}

/** Load a language's catalogue (needed once before localizeSync). */
export async function ensureLang(lang: Lang): Promise<void> { if (lang !== "he") await load(lang); }
const CONJ: Record<string, string> = { en: "and ", ru: "и ", ar: "و" };
/** "ו" (and) in front of a translated phrase or name is kept as a conjunction; other one-letter prefixes (ה ב ל מ ש כ) go with the Hebrew. */
const conj = (pre: string | undefined, lang: Lang) => (pre?.startsWith("ו") ? CONJ[lang] ?? "" : "");
const SEP = /( \/ |: |, )/;
const ISO = /[\u2066-\u2069\u200e\u200f\u2060]/g;
const unesc = (x: string) => x.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const escOut = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** Whole names from the data (streets, zones, neighbourhoods) inside one text: "A / B" and "zone: part" are translated part by part. */
function translateNames(t: string, nm: Map<string, string>, html: boolean): string {
  const get = (x: string) => nm.get((html ? unesc(x) : x).replace(ISO, "").trim());
  const put = (x: string, v: string) => (html ? escOut(v) : v);
  const whole = get(t);
  if (whole) return t.replace(/^([\s\u2066-\u2069\u200e\u200f\u2060]*)[\s\S]*?([\s\u2066-\u2069\u200e\u200f\u2060]*)$/, (_m, a: string, b: string) => `${a}${put(t, whole)}${b}`);
  const parts = t.split(SEP);
  if (parts.length < 3 || !parts.some((x, i) => i % 2 === 0 && get(x))) return t;
  return parts.map((x, i) => {
    const v = i % 2 ? undefined : get(x);
    return v ? x.replace(/^([\s\u2066-\u2069\u200e\u200f\u2060]*)[\s\S]*?([\s\u2066-\u2069\u200e\u200f\u2060]*)$/, (_m, a: string, b: string) => `${a}${put(x, v)}${b}`) : x;
  }).join("");
}
/** Synchronous variant for plain text (PowerPoint export); the catalogue must be loaded with ensureLang. */
export function localizeSync(text: string, lang: Lang): string {
  const hit = cache.get(lang);
  if (lang === "he" || !hit) return text.split(OWN).join("");
  const whole = hit.names.get(text.replace(/[\u2066-\u2069\u200e\u200f\u2060]/g, "").trim());
  if (whole && !text.includes("<")) return whole;
  // In this order: (1) a text that is only a name, (2) the report's own marked name, (3) data names (streets, zones), (4) the fragment catalogue,
  // longest first (phrases such as "רחובות מובילים" win over the shorter name inside them), (5) the remaining unambiguous names.
  text = text.replace(/>([^<>]*&(?:quot|#39);[^<>]*)</g, (_m, x: string) => `>${unesc(x)}<`); // quotes inside names and fragments (נת"צ, עי"ש)
  let t = hit.xre ? text.replace(hit.xre, (_m, tag: string, _a: string, n: string) => `${tag}${hit.names.get(n) ?? n}`) : text;
  // The marked own name is translated first (so the catalogue cannot take it for the ordinary word), then the catalogue; a one-letter
  // prefix left in front of the marker (ב${name} in a title) goes with it, one that a catalogue fragment already consumed (אירעו ב) is gone.
  if (hit.ore) t = t.replace(hit.ore, (_m, n: string) => { const k = unesc(n); const nmv = hit.nm.get(k); return `${OWN}${hit.names.get(k) ?? (nmv !== undefined ? (t.includes("<") ? escOut(nmv).replace(/"/g, "&quot;") : nmv) : n)}${OWN}`; });
  if (hit.nm.size && !t.includes("<")) t = t.replace(/(^|[,;] ?)([^(),;]{2,40}?)( \()/g, (m, a: string, n: string, c: string) => { const v = hit.nm.get(n.trim()); return v ? `${a}${v}${c}` : m; }); // "name (3, 5.6 ...)" lists
  if (hit.nm.size) t = t.includes("<") ? t.replace(/>([^<>]+)</g, (_m, x: string) => `>${translateNames(x, hit.nm, true)}<`) : translateNames(t, hit.nm, false);
  t = t.replace(hit.re,(m, g1: unknown) => { const pre = typeof g1 === "string" ? g1 : undefined; return `${conj(pre, lang)}${hit.map[pre ? m.slice(pre.length) : m] ?? hit.map[m] ?? m}`; });
  if (hit.pre) t = t.replace(hit.pre, (_m, n: string) => hit.names.get(n) ?? n);
  t = t.replace(hit.re2, (m, g1: unknown) => { const pre = typeof g1 === "string" ? g1 : undefined; return `${conj(pre, lang)}${hit.map[pre ? m.slice(pre.length) : m] ?? hit.map[m] ?? m}`; });
  t = t.replace(/(?<![א-ת])((?:ו?[בלמ]|ו)?)\u2060([^\u2060]*)\u2060/g, (_m, pre: string, n: string) => `${conj(pre, lang)}${n}`);
  if (hit.nre) t = t.replace(hit.nre, (_m, pre: string, n: string) => `${conj(pre, lang)}${hit.names.get(n) ?? n}`);
  return t.split(OWN).join("");
}

/** Localise rendered bulletin HTML. Hebrew is returned unchanged. */
export async function localize(html: string, lang: Lang): Promise<string> {
  if (lang === "he") return html.split(OWN).join("");
  await load(lang);
  return localizeSync(html, lang);
}
