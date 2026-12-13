// Settings tab: per-source status + upload. Next year the owner just re-uploads the new files here.
import { esc } from "./charts.ts";

interface SourceInfo {
  id: string; label: string; owner: string; description: string; accept: string; required: boolean;
  usedFor: string; cadence: string; loaded: boolean; filename: string | null; uploadedAt: string | null; rows: number | null; detail: string | null;
}

export async function renderSettings(root: HTMLElement, onChanged: () => void): Promise<void> {
  const sources: SourceInfo[] = await (await fetch("/api/sources")).json();
  root.innerHTML = `<h2 style="margin-top:0">מקורות נתונים</h2>
  <p class="hint">כאן מעדכנים את הנתונים שמזינים את העלון. כשמתפרסמת גרסה חדשה של קובץ (למשל בשנה הבאה), גוררים אותה לשדה המתאים. הקובץ החדש מחליף את הקודם והעלונים מתעדכנים מיד.</p>
  ${sources.map((s) => card(s)).join("")}`;
  for (const s of sources) wire(root, s, onChanged, () => renderSettings(root, onChanged));
}

function card(s: SourceInfo): string {
  const when = s.uploadedAt ? new Date(s.uploadedAt).toLocaleString("he-IL") : "";
  return `<div class="src" id="src-${s.id}">
    <div><h3>${esc(s.label)}
      <span class="pill ${s.loaded ? "ok" : s.required ? "no" : "opt"}">${s.loaded ? "נטען" : s.required ? "חסר" : "אופציונלי"}</span></h3>
      <div class="owner">${esc(s.owner)} · עדכון: ${esc(s.cadence)}</div>
      <p>${esc(s.description)}</p>
      <div class="meta"><b>משמש ל:</b> ${esc(s.usedFor)}</div>
      ${s.loaded ? `<div class="meta"><b>קובץ נוכחי:</b> ${esc(s.filename)} · ${s.rows?.toLocaleString("he-IL")} שורות${s.detail ? " · " + esc(s.detail) : ""} · נטען ${esc(when)}</div>` : ""}
    </div>
    <div class="upload"><label class="drop" id="drop-${s.id}">גררו קובץ לכאן או לחצו לבחירה<br/><small>${esc(s.accept)}</small>
      <input type="file" accept="${esc(s.accept)}" hidden /></label>
      <div class="result" id="res-${s.id}" aria-live="polite"></div></div></div>`;
}

function wire(root: HTMLElement, s: SourceInfo, onChanged: () => void, rerender: () => void) {
  const drop = root.querySelector<HTMLElement>(`#drop-${s.id}`)!;
  const input = drop.querySelector<HTMLInputElement>("input")!;
  const res = root.querySelector<HTMLElement>(`#res-${s.id}`)!;
  const send = async (file: File) => {
    res.className = "result";
    res.textContent = `מעלה ומייבא את ${file.name}… (קבצים גדולים יכולים לקחת עד דקה)`;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch(`/api/sources/${s.id}`, { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "שגיאה");
      res.className = "result good";
      res.textContent = `נטענו ${Number(j.rows).toLocaleString("he-IL")} שורות ${j.detail ?? ""} (${j.seconds.toFixed(1)} שניות)`;
      onChanged();
      setTimeout(rerender, 1500);
    } catch (e) {
      res.className = "result err";
      res.textContent = `הטעינה נכשלה: ${e instanceof Error ? e.message : e}`;
    }
  };
  drop.addEventListener("click", () => input.click());
  input.addEventListener("change", () => input.files?.[0] && send(input.files[0]));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer?.files?.[0]; if (f) send(f); });
}
