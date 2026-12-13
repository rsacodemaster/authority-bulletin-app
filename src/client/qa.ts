// "בקרת איכות" tab: runs the control checks on the server and shows them; the CSV is the control file to keep.
import { esc } from "./charts.ts";

interface Check { area: string; check: string; status: "ok" | "warn" | "fail" | "info"; value: string; expected: string; note: string }
const LABEL = { ok: "תקין", warn: "אזהרה", fail: "שגיאה", info: "מידע" };

export async function renderQa(root: HTMLElement): Promise<void> {
  root.innerHTML = `<h2 style="margin-top:0">בקרת איכות</h2>
  <p class="hint">בדיקות קבועות על כל מקורות הנתונים ועל חישובי העלון. מומלץ להריץ בדיקה מלאה אחרי כל עדכון קובץ ולשמור את קובץ הבקרה.</p>
  <div class="qa-actions"><button class="primary" id="qa-full">בדיקה מלאה (כולל הפקת עלון לכל הרשויות)</button>
  <a class="secondary btnlink" href="/api/qa.csv?full=1" download>הורדת קובץ בקרה (CSV)</a><span class="hint" id="qa-status"></span></div><div id="qa-body">טוען…</div>`;
  const body = root.querySelector<HTMLElement>("#qa-body")!, status = root.querySelector<HTMLElement>("#qa-status")!;
  const load = async (full: boolean) => {
    status.textContent = full ? "מריץ בדיקה מלאה… (עד דקה)" : "";
    const r = await (await fetch(`/api/qa${full ? "?full=1" : ""}`)).json();
    const s = r.summary;
    body.innerHTML = `<div class="qa-summary"><span class="pill ok">${s.ok} תקין</span><span class="pill warnp">${s.warn} אזהרות</span><span class="pill no">${s.fail} שגיאות</span><span class="pill opt">${s.info} מידע</span>
      <span class="hint">נבדק ${new Date(r.generatedAt).toLocaleString("he-IL")}${full ? " · נשמר בתיקיית data/qa" : ""}</span></div>
      <table class="t qa"><thead><tr><th>תחום</th><th>בדיקה</th><th>סטטוס</th><th>ערך</th><th>צפוי</th><th>הערה</th></tr></thead><tbody>
      ${(r.checks as Check[]).map((c) => `<tr class="qa-${c.status}"><td>${esc(c.area)}</td><td>${esc(c.check)}</td><td><span class="qa-badge ${c.status}">${LABEL[c.status]}</span></td><td>${esc(c.value)}</td><td>${esc(c.expected)}</td><td class="hint">${esc(c.note)}</td></tr>`).join("")}
      </tbody></table>`;
    status.textContent = "";
  };
  root.querySelector("#qa-full")!.addEventListener("click", () => void load(true));
  await load(false);
}
