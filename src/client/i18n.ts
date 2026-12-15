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

export function currentLang(): Lang {
  const q = new URLSearchParams(location.search).get("lang") ?? localStorage.getItem("bulletinLang") ?? "he";
  return LANGS.some((l) => l.code === q) ? (q as Lang) : "he";
}
export const setLang = (l: Lang) => localStorage.setItem("bulletinLang", l);
export const langDir = (l: Lang) => LANGS.find((x) => x.code === l)!.dir;

const cache = new Map<Lang, { re: RegExp; map: Record<string, string> }>();
async function load(lang: Lang) {
  const hit = cache.get(lang);
  if (hit) return hit;
  const map = (await (await fetch(`/i18n/${lang}.json`)).json()) as Record<string, string>;
  // Very short fragments (1-2 letters) and regex leftovers would also match inside longer untranslated words: skip them.
  const keys = Object.keys(map).filter((k) => map[k] && k.replace(/[^א-ת]/g, "").length >= 3 && !/\)\?|\?\)|\||\\/.test(k)).sort((a, b) => b.length - a.length);
  const re = new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  const entry = { re, map };
  cache.set(lang, entry);
  return entry;
}

/** Localise rendered bulletin HTML. Hebrew is returned unchanged. */
export async function localize(html: string, lang: Lang): Promise<string> {
  if (lang === "he") return html;
  const { re, map } = await load(lang);
  return html.replace(re, (m) => map[m] ?? m);
}
