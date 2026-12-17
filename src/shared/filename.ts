// Export file names, shared by the PDF endpoint (server) and the PPTX export (client):
//   עלון מגמות יבנה - עברית.pdf
export const LANG_FILE_LABEL: Record<string, string> = { he: "עברית", en: "אנגלית", ar: "ערבית", ru: "רוסית" };

export function exportFileName(authorityName: string, lang: string, ext: "pdf" | "pptx"): string {
  const clean = authorityName.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim();
  return `עלון מגמות ${clean} - ${LANG_FILE_LABEL[lang] ?? lang}.${ext}`;
}
