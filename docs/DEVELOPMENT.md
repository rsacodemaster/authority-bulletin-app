# Development guide

## Requirements

- Node.js 24 or later (uses the built-in `node:sqlite`).
- Microsoft Edge or Google Chrome for PDF export (set `CHROME_PATH` if it is not found automatically).
- About 1 GB of disk for the database once all sources are loaded.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs dependencies |
| `npm start` | Builds the client, starts the server on http://localhost:3000 |
| `npm run dev` | Server with file watching (rebuild the client with `npm run build:client`) |
| `npm run build:client` | Bundles `src/client/main.ts` into `public/app.js` |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run seed -- <source> <file>` | Loads one data source from the command line |
| `npm run qa` | Full quality control; CSV report in `data/qa/` |
| `npm run superfile:db` | Converts the Ralbad Superfile into an indexed SQLite database |
| `npm run logos` | Downloads authority logos |

`start.cmd` installs packages, starts the app and opens the browser (Windows).

## Typical workflow

1. Change `src/server/report.ts` (numbers) or `src/client/bulletin.ts` / `widgets.ts` / `report.css` (layout).
2. `npm run typecheck && npm run build:client`.
3. Restart the server after any server-side change (the report is memoised per data version).
4. Open an authority (for example Holon, code 6600), check the browser view and the PDF at `/api/report/6600/pdf`.
5. Check that no page overflows (794 px) and that numbers match `npm run qa`.

## Adding a page

1. Add the fields to `buildReport` in `report.ts`.
2. Write `pMyPage(r)` in `bulletin.ts` using `page(title, sub, body, r)` and the widgets.
3. Add it to `renderBulletin` in the right order. `page()` numbers the pages automatically.
4. Add a slide in `pptx.ts` if it should be in the deck.
5. Add a QA check in `qa.ts` if the numbers can be cross-checked in SQL.

## Adding a data source

1. Write an importer in `src/server/importers/`, returning `{ rows, detail }` and calling `recordSource(id, filename, rows, detail)`.
2. Register it in `src/server/sources.ts` (label, importer, required or optional).
3. Document it in `docs/DATA_SOURCES.md`.

## Testing

There is no unit-test framework. Verification is the QA tab (`npm run qa`), which generates the bulletin for every authority and compares the bulletin to direct table counts, plus visual comparison of the PDF with the reference bulletin.

