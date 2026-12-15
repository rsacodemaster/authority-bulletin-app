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
const cache = new Map<Lang, { re: RegExp; map: Record<string, string>; names: Map<string, string>; nre: RegExp | null }>();
async function load(lang: Lang) {
  const hit = cache.get(lang);
  if (hit) return hit;
  const map = (await (await fetch(`/i18n/${lang}.json`)).json()) as Record<string, string>;
  // Very short fragments (1-2 letters) and regex leftovers would also match inside longer untranslated words: skip them.
  const keys = Object.keys(map).filter((k) => map[k] && k.replace(/[^א-ת]/g, "").length >= 3 && !/\)\?|\?\)|\||\\/.test(k)).sort((a, b) => b.length - a.length);
  const re = new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  // Authority names (from the DB): whole Hebrew names, optionally with a one-letter prefix (ב/ל/מ), are replaced before the fragment catalogue.
  const list = ((await (await fetch("/api/authority-names")).json()) as AuthName[]).filter((n) => n[lang as "en" | "ar" | "ru"]);
  const names = new Map(list.map((n) => [n.he, n[lang as "en" | "ar" | "ru"]]));
  const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nre = list.length ? new RegExp(`(?<![א-ת])[בלמ]?(${[...names.keys()].sort((a, b) => b.length - a.length).map(esc).join("|")})(?![א-ת])`, "g") : null;
  const entry = { re, map, names, nre };
  cache.set(lang, entry);
  return entry;
}

/** Load a language's catalogue (needed once before localizeSync). */
export async function ensureLang(lang: Lang): Promise<void> { if (lang !== "he") await load(lang); }
/** Synchronous variant for plain text (PowerPoint export); the catalogue must be loaded with ensureLang. */
export function localizeSync(text: string, lang: Lang): string {
  const hit = cache.get(lang);
  if (lang === "he" || !hit) return text;
  const t = hit.nre ? text.replace(hit.nre, (_m, n: string) => hit.names.get(n) ?? n) : text;
  return t.replace(hit.re, (m) => hit.map[m] ?? m);
}

/** Localise rendered bulletin HTML. Hebrew is returned unchanged. */
export async function localize(html: string, lang: Lang): Promise<string> {
  if (lang === "he") return html;
  await load(lang);
  return localizeSync(html, lang);
}
