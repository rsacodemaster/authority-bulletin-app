// Document language. The bulletin is written in Hebrew; for other languages the rendered HTML is localised by replacing every
// Hebrew text fragment with its translation from public/i18n/<lang>.json (the fragment list is public/i18n/catalog.json,
// produced by `npm run i18n:extract`). Names that come from the data (authorities, streets) stay as they are.
export type Lang = "he" | "en" | "ar" | "ru";
export const LANGS: { code: Lang; label: string; dir: "rtl" | "ltr" }[] = [
  { code: "he", label: "עברית", dir: "rtl" },
  { code: "en", label: "English", dir: "ltr" },
  { code: "ar", label: "العربية", dir: "rtl" },
  { code: "ru", label: "Русский", dir: "ltr" },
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
type Entry = { re: RegExp; map: Record<string, string>; names: Map<string, string>; nre: RegExp | null; xre: RegExp | null; ore: RegExp | null };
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
  // Very short fragments (1-2 letters) and regex leftovers would also match inside longer untranslated words: skip them.
  const keys = Object.keys(map).filter((k) => map[k] && k.replace(/[^א-ת]/g, "").length >= 3 && !/\)\?|\?\)|\||\\/.test(k)).sort((a, b) => b.length - a.length);
  // A fragment that begins/ends with a whole Hebrew word (3+ letters) must not start/end inside a longer Hebrew word (רחובות מובילים is
  // not "Rehovot ...", השנים is not "ה" + שנים). Fragments that end/begin in a one- or two-letter prefix (היו ב, ל־) continue into inserted data.
  const edge = (k: string) => {
    const head = /^[א-ת]+/.exec(k)?.[0].length ?? 0, tail = /[א-ת]+$/.exec(k)?.[0].length ?? 0;
    return `${head >= 3 ? `(?<![${HEB}])` : ""}${esc(k)}${tail >= 3 ? `(?![${HEB}])` : ""}`;
  };
  const re = new RegExp(keys.map(edge).join("|"), "g");
  // Authority names (from the DB): whole Hebrew names, optionally with a one-letter prefix (ב/ל/מ), optionally after ו.
  const list = ((await (await fetch("/api/authority-names")).json()) as AuthName[]).filter((n) => n[lang as "en" | "ar" | "ru"]);
  const names = new Map(list.map((n) => [n.he, n[lang as "en" | "ar" | "ru"]]));
  const sorted = (pred: (n: string) => boolean) => [...names.keys()].filter(pred).sort((a, b) => b.length - a.length).map(esc);
  const plain = sorted((n) => !AMBIGUOUS.has(n)), all = sorted(() => true);
  const nre = plain.length ? new RegExp(`(?<![${HEB}])(?:ו?[בלמ]|ו)?(${plain.join("|")})(?![${HEB}])`, "g") : null;
  // A cell, label or title whose whole text is a name (never a <th> column header: "אזור" there is the word, not the authority).
  const xre = all.length ? new RegExp(`(<(?!th[\\s>])[a-zA-Z][^>]*>)(${PAD})(${all.join("|")})(${PAD})(?=<)`, "g") : null;
  const ore = all.length ? new RegExp(`${OWN}(${all.join("|")})${OWN}`, "g") : null;
  const entry: Entry = { re, map, names, nre, xre, ore };
  cache.set(lang, entry);
  return entry;
}

/** Load a language's catalogue (needed once before localizeSync). */
export async function ensureLang(lang: Lang): Promise<void> { if (lang !== "he") await load(lang); }
/** Synchronous variant for plain text (PowerPoint export); the catalogue must be loaded with ensureLang. */
export function localizeSync(text: string, lang: Lang): string {
  const hit = cache.get(lang);
  if (lang === "he" || !hit) return text.split(OWN).join("");
  const whole = hit.names.get(text.replace(/[\u2066-\u2069\u200e\u200f\u2060]/g, "").trim());
  if (whole && !text.includes("<")) return whole;
  // In this order: (1) a text that is only a name, (2) the report's own marked name, (3) the fragment catalogue, longest first (phrases such
  // as "רחובות מובילים" win over the shorter name inside them), (4) the remaining unambiguous names.
  let t = hit.xre ? text.replace(hit.xre, (_m, tag: string, _a: string, n: string) => `${tag}${hit.names.get(n) ?? n}`) : text;
  // The marked own name is translated first (so the catalogue cannot take it for the ordinary word), then the catalogue; a one-letter
  // prefix left in front of the marker (ב${name} in a title) goes with it, one that a catalogue fragment already consumed (אירעו ב) is gone.
  if (hit.ore) t = t.replace(hit.ore, (_m, n: string) => `${OWN}${hit.names.get(n) ?? n}${OWN}`);
  t = t.replace(hit.re, (m) => hit.map[m] ?? m);
  t = t.replace(/(?<![א-ת])(?:ו?[בלמ]|ו)?\u2060([^\u2060]*)\u2060/g, "$1");
  if (hit.nre) t = t.replace(hit.nre, (_m, n: string) => hit.names.get(n) ?? n);
  return t.split(OWN).join("");
}

/** Localise rendered bulletin HTML. Hebrew is returned unchanged. */
export async function localize(html: string, lang: Lang): Promise<string> {
  if (lang === "he") return html;
  await load(lang);
  return localizeSync(html, lang);
}
