# Architecture

TypeScript only. One Node 24 process serves the API and the static client; there is no native dependency (SQLite is the built-in `node:sqlite`).

```
                 +-----------------------------+
 data files ---> |  importers (src/server/     |
 (xlsx/csv/geo)  |  importers/*) via Settings  |
                 +--------------+--------------+
                                v
                        data/app.sqlite
                                |
        +-----------------------+------------------------+
        v                       v                        v
  report.ts (buildReport)   qa.ts (checks)        map.ts / zones.ts / insights.ts
        |                                                |
        +----------------- JSON  /api/report/:code ------+
                                |
                 +--------------+---------------+
                 v                              v
   src/client/bulletin.ts (HTML/SVG)     src/client/pptx.ts (pptxgenjs)
                 |
          browser / PDF (puppeteer-core -> local Edge or Chrome)
```

## Server (`src/server`)

| File | Role |
|---|---|
| `index.ts` | Express 5 API: authority list, report JSON, PDF, uploads (multer), settings, QA, logos |
| `db.ts` | SQLite connection, `data_sources` bookkeeping, helpers (`q`, `q1`, `tableExists`) |
| `sources.ts` | Registry of data sources: id, label, importer, whether it is required |
| `importers/*` | One importer per source. They validate columns, write tables and call `recordSource` |
| `report.ts` | `buildReport(code)`: every number in the bulletin. The result is memoised per data version |
| `regional.ts` | Regional councils: composed from localities, inter-urban roads, settlement matrix |
| `insights.ts` | Age bands, recommendation rules, deep-dive topic selection |
| `persons.ts`, `superfile.ts`, `profile-sf.ts` | Person-level data and the Superfile link to accident rows |
| `map.ts`, `geo.ts`, `zones.ts` | Street-network projection, ITM to WGS84, traffic zones |
| `pdf.ts` | PDF rendering through puppeteer-core and the locally installed Chromium browser |
| `qa.ts`, `checkall.ts` | Quality-control checks |

## Client (`src/client`)

Bundled by esbuild into `public/app.js` (not committed; `npm start` builds it).

| File | Role |
|---|---|
| `main.ts` | Authority picker, tabs, interactive map |
| `bulletin.ts` | Bulletin pages. `renderBulletin` assembles them; each page is a function returning HTML |
| `widgets.ts` | Reusable cards: `hero`, `donut`, `stackRows`, `splitCols`, `insights`, `keyvals`, `summary`, icons |
| `charts.ts` | SVG charts: columns, grouped, stacked years, marks, pair bars, horizontal bars, gauge |
| `pptx.ts` | PowerPoint export with native charts |
| `settings.ts`, `qa.ts` | Settings and quality-control tabs |

Styling lives in `public/styles.css` (application) and `public/report.css` (bulletin pages, 130x210 mm). The widget classes are scoped under `#bulletin`.

## Data flow of a page

1. `GET /api/report/:code` calls `buildReport`, which runs SQL against `data/app.sqlite` and returns one JSON document (profile, accidents, casualties, hotspots, road, pedestrians, risk, peers, ranking, map, zones, persons, micro, recommendations).
2. The client renders every page from that JSON, so the browser view, the PDF and the PowerPoint use the same numbers.
3. `GET /api/report/:code/pdf` opens the page in headless Edge/Chrome and prints it.

## Conventions

- Years are written `2021 - 2025` (spaces around a plain hyphen, never an en or em dash). Use `rng()` / `yrs()` in `bulletin.ts`.
- The words "Superfile" never appear in the bulletin or deck; use "נתוני הרלב״ד".
- Percentages in bars and labels are rounded to whole numbers; bars with equal rounded values are drawn with equal heights.
- PowerPoint text always goes through `iso()` (bidi clean-up); never add text to a slide without the `guard()` wrapper.
- A page must fit its 794 px height: check with `page.scrollHeight > page.clientHeight` on `#bulletin .page`.
