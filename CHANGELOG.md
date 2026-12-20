# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.12.1] - 2026-12-18

- National marker lines and their legend are teal green (#00A388) instead of black, in every chart (#139).
- KPI icons (crash, car, medical, wheelchair) are the exact vector icons of the Holon 2026 baseline report (#139).
- Year totals above the stacked fatal/severe bars are neutral grey instead of navy, which read as the fatal series (#139).
- The fatal / killed series is teal green (#00A388) instead of deep blue in all charts, legends, map dots and the PowerPoint export (#139).
- The accident map (points view) follows the baseline report: pale-blue built-up area with an outline, major roads in grey, one dot per place (green 1, yellow 2-4, red 5+; no numbers or rings), numbered leading junctions, scale bar, north arrow and the key inside the map with the junction names (#139). Neighbouring-town labels and route numbers of the baseline are not drawn: the data has no place labels or route numbers.
- Age-group chart of the road-user page is a horizontal paired-bar chart (the 12 column labels overlapped) (#139).
- Stacked-bar legends say that the grey number above a bar is the total; the legend swatch for a line is chosen by the item, not by its colour (#139).
- Traffic lights are standing (red on top) everywhere: rank lines of the risk-group cards, the national-ranking tables and the legend; the light sits at the start of the rank text (right in RTL, left in LTR), vertically centred, with a lighter housing (#141).
- Stacked 100% bars use one palette for every bar of a chart, so the legend matches the authority row and the national row (#141).
- Pedestrian page: tombstone icon (no marking) on the killed card; the yearly chart fills the card height (#141).
- Paired-bar charts: about 1 mm between the two value labels of a pair, so they no longer touch; the legend of the points map is 25% larger with bigger fonts; junction counts are centred under their header (#141).
- Data sources list shows the source title and year only, no file names; four sources that showed raw ids got titles (translated to en/ru/ar). The back page is tighter (two-column sources) so the logos are no longer clipped in any language (#141).
- Cover of LTR reports (English, Russian): title, rule and basis text aligned to the left, logos mirrored (#142).
- LTR reports (English, Russian) are a true mirror of the layout: page title and page number, columns, cards, icons, tables, legends and text start at the left; horizontal-bar charts have their labels on the left and bars growing rightwards; the key inside the accident map is left-aligned too (#142).
- English: typo \"Sslightly injured\" fixed in three catalogue entries (#143).
- Horizontal-bar charts: the label column fits long English/Russian labels (wider estimate, smaller font if still too long), so labels no longer run under the bars (#144).
- Pages whose English/Russian text is longer than the Hebrew are shrunk further to fit (up to 40% instead of 20%), so the last box of a page is no longer cut off (#144).
- LTR tables: column headers start where their column's text starts (they were centred and looked shifted); numeric columns end at the right edge (#145).
- Street name "נופר" is Nofar / Нофар / نوفار in the en/ru/ar name dictionaries (was Nofer) (#146).
- Chart labels (bar-chart labels, weekday and age axis labels) are measured after translation and set smaller to fit their column, so no label runs over a bar or touches its neighbour; the national value label of the age chart moves below its line when it would collide with the next bar's value (#147).
- National-ranking box: the traffic light sits beside the figures (start side: left in LTR, right in RTL) instead of under them, so the box is much lower (#148).
- \"Versus the average\" gauge of the ranking tables runs left to right in LTR reports (zero at the left edge) (#149).
- Ranking tables: the rank figures (rank in group, rank in Israel) are centred under their headers (#150).
- PowerPoint recommendations slide: bullets sit at the start edge of each line (right in Hebrew/Arabic) instead of at the far end (#151).
- PowerPoint charts: bars have soft rounded corners (round outline join in the bar's own colour); charts stay editable (#152).
- PowerPoint: the map slide's key and texts are translated to the deck language and mirrored in LTR decks (#153); chart value labels are white inside stacked bars and navy elsewhere (#154); wider gaps between paired bars and smaller paired labels (#153).
- QA-2 quick wins: "two-wheeled electric" renamed "electric micro-mobility devices" (כלים זעירים חשמליים) with a glossary definition (#93, #104); regional-manager abbreviation spelled out in the method text (#85); ranking tables: no arrow on above-average values, centred column headers and values (#92, #88); "rate"/"residents" headings on the comparison chart (#99); "comparison-group average" in the national-rank box (#100); clearer traffic-light key (#96); back-page logos in white without a rectangle (#86). English, Russian and Arabic strings added (Russian/Arabic pending translator review, #14).
- Road-user page insight reworded ("fatalities and seriously injured" instead of "severe casualties", riders of motorcycles) (#67); a "how to read the tables" note under the national ranking tables explains group average, rank in group and national rank (#89, #91); PPTX slide titles and subtitle aligned with the bulletin (#133).
- The authority map has a page of its own (the bulletin is now 16 pages): the full street network (main and secondary streets), the main streets named, neighbouring cities and the roads around the city in grey, place names, north and scale, with the accident dots and the numbered leading junctions; the key sits in a strip below the map and names the junctions. Heat map, traffic-zone and employment views run on the same street map; the traffic-zone page keeps the top-10 table and a larger zone map. The PPTX map slide shows the map with the key as text beside it. English, Russian and Arabic strings and 21 street-name translations added (#155). Not included: residential/industrial areas (no land-use layer in the data).
- Big cities (250+ fatal and severe accidents, currently Tel Aviv-Yafo): after the authority map, close-up street maps of the 4 traffic zones with the most accidents (two per page, zone outline highlighted, leading-junction numbers), with a note that the other zones are available on request; matching PPTX slides; smaller dots on the city-wide map. The map on the profile page is larger (up to 100 mm high). Translations and 18 more street names added (#156).
- Profile-page accident map shows the street schematic (minor, secondary and main streets over the built-up area) instead of a plain blue blob (#157).
- QA-2: table 1 labels no longer wrap (#87); the age-rate definition under the risk-groups table is rewritten (#95). English and Russian are paused (removed from the language picker; catalogues kept) until further notice; Hebrew and Arabic only (#16).
- Risk-groups page and national ranking: "נפגעים רוכבי כלים זעירים חשמליים" and "נפגעים רוכבי אופנוע" (killed and severely injured motorcycle riders from the person-level file, ranked per 10,000 residents) replace "motorcycles involved" (#94).
- Age groups of the risk-groups page, national ranking and insights are exact: 0–14, 15–64 and 65+ (was 0–19 and 20–64, which cut across the 15–17 and 18–24 groups); casualties, residents and national shares are all recomputed on these bands (#103). When the person-level file is missing, the fallback still uses the hatzav 0–19 columns.
- Back page data sources: plain names with the publisher in brackets (e.g. "אזורי תנועה – גבולות (נתיבי ישראל, מודל ארצי)"), a link to the publisher's site for public sources only (cbs.gov.il, data.gov.il, mapa.co.il, iroads.co.il); internal Ralbad sources keep a general name and no link (#84).
- Localities above 100,000 residents: no accident dots on the authority map and the profile map (too busy); numbered leading junctions and the street network stay, with a note; the traffic-zone close-up pages are not produced for them (#159).
- Fatal accidents and killed are light red (the traffic-light red) in every chart, legend and the PPTX instead of green (#160).
- Map street names follow the accidents, not the road class: only streets with at least 4 accidents with casualties (2021-2025), at most 5 names per map, ranked by accident count; neighbouring-city names are small and quiet (13 px, 60% opacity) (#161).
- Users page: the national card now reads "משתמשי דרך פגיעים – ממוצע ארצי (דרכים עירוניות בישראל)" instead of only "דרכים עירוניות בישראל" (#50).
- Cover: the wave is replaced by a rough dry-brush edge (a white sweep with many thin bristle streaks, gaps and a jagged edge, drawn as one fixed SVG), in the PDF and in the PowerPoint cover (#26).
- Road-users page: the vulnerable road users are defined in the card label (a separate footnote was removed because it pushed the source note off the page) (#22). Lanes chart: a note states that lanes are recorded for only part of the street network and that many 3+ lane segments are slip roads and junction approaches (#114).
- Map: industrial areas (GISrael IS_CTY, TYPE 33/34, new table built_up, loaded with scripts/import-cty.ts) are drawn in their own colour with a key entry; street-length file reloaded with the updated version (697 localities, without localities 3870-3898 that have no street codes) (#162).
- Street network charts (posted speed, lanes) now compare the authority with the national network, so the up-to-30 km/h class has a national reference; the street-length file in source-data was replaced by the updated version (#23).
- Arabic translation pack (`translation/`) regenerated from the current build: 1,096 units, 1,077 with a current draft, 19 new units without a draft.
- Smaller PDF files: street segments are chained and thinned and the PDF is repacked with rounded coordinates (Tel Aviv-Yafo 3.5 MB -> 2.1 MB, no visible change) (#164).
- Traffic-zone map note: the zones can be viewed in detail in the "Hatzav" system (#164).
- Speed card (road characteristics): new "up to 30 km/h" class, taken from the posted speed of the accident's street (STR_SPEED_KPH file, table `street_speed`, `scripts/import-street-speed.ts`) (#165). A footnote credits the source (Mapa).
- Peer review fixes (#166): a severe accident counts at least one severely injured person (the accident file lags behind the person file for the latest months: Umm al-Fahm 2025 showed 4 instead of 5; the DB and the importer are corrected); pedestrians by year are counted per person from the person file (Yavne 2025: 11, not 10); in the pedestrian "other party" matrix a vehicle owner counts as a vehicle and an unclassified vehicle ranks below a known one (motorcycle 4, no more "no other party" for a hit-and-run); residents / non-residents shares are out of all casualties, unknown residence shown (88% / 6% / 6%); one term, "killed and severely injured", instead of "severe casualties"; "motorcycle and scooter" wherever the category is meant; "tiuv hanetunim"; the redundant "fatal and severe" card removed from the accidents page; the national marker line and the single-accident map dots are blue instead of green; twelve distinguishable colours in the casualty age chart; the first / last place in the peer ranking keeps the green / red bar and the empty grey bar in its header is gone; centred year columns, a note on what "truck and commercial" includes, the source of the trucks card and how the annual rates are calculated.
- Peer review of the Tel Aviv-Yafo bulletin (#167): a chart legend with many groups (casualty age) is laid out in two aligned rows that read in the direction of the bars.
- The CBS source note no longer names the files (just "CBS"); the header row of the peer ranking no longer has an empty grey bar (#167).
- Killed and severely injured persons, and the number of fatal and severe accidents per year, now come from the person-level file (urban roads) instead of the accident table, which lags behind for the latest months: Tel Aviv-Yafo 2025 shows 194 severe accidents and 198 severely injured, matching the Power BI; the peer and national rates use the same source (#167).
- All chart columns have rounded corners (yearly stacked bars, percentage columns) (#158).

## [1.12.0] - 2026-12-18

Complete en/ru/ar translation (#138). Verified by scanning the rendered report of all 257 authorities in each language: 0 Hebrew leftovers; 32 PDFs and the PowerPoint export checked.

### Added
- Name dictionary `public/i18n/names.{en,ru,ar}.json` (3,347 street, zone, neighbourhood and locality names, e.g. "יבנה מזרח" = "Yavne East"), applied to whole cells and to "A / B", "zone: part" and comma lists.
- Translations for infrastructure labels (crossing, sidewalk, bus lane...), source file names and short phrases ("ק״מ", "על", "כל", "כ־", "ו־").

### Fixed
- The authority's own name is the city name only where it is the name: Rehovot, Azor, Sderot, Gezer... are never "Streets", "Area", "Boulevards"; the ordinary word is translated as a word ("רחובות מובילים" = "Leading streets"). PowerPoint export included (it had left them in Hebrew).
- Hebrew prefix letters in front of translated phrases and names ("ו" = and) no longer leave half-translated words; long sentences containing a name (e.g. a council split note) stay whole.
- Multi-word names with their own words ("בני ברק", 'עי"ש') are no longer broken by phrase fragments ("בני" = aged).
- Group label was HTML-escaped twice (`&quot;` showed on the comparison page, in Hebrew too).
- Change badges are re-measured when the report tab is shown again (they overlapped after choosing an authority while another tab was open).
- Street-length credit and the "אורך רחוב" definition follow the data: the GIS-team wording appears only when a listed street takes its length from the file; the fallback note counts the streets shown. The README and source description no longer say the file feeds the network length.
- PowerPoint chart categories (peer authorities) are translated.

## [1.11.0] - 2026-12-17

Street lengths from the Ralbad GIS team's file. **Street-level rates are not comparable with earlier editions.** Reviewed by an Opus advisor pass; 8 findings fixed.

### Added
- Street-length file `streets_by_code_for_city_sum.xlsx` from the Ralbad GIS team (updated version, grouped by city and street code, 4 length categories; 48,655 streets, 706 localities; divided roads counted once via a 30 m buffer) loaded into the table `street_lengths` by the new importer `src/server/importers/street-lengths.ts` (`npm run seed -- street_lengths <file>`; idempotent, duplicate keys summed, blank lengths skipped) (#137).
- QA check: match rate between accidents on named streets and the file (96%) and the number of streets that fall back to GIS lengths.

### Fixed
- Authority names replaced parts of ordinary words in en/ru/ar ("רחובות מובילים" came out as "Rehovot מובילים", "אזור תנועה" as "Azor תנועה"): fragment keys now respect Hebrew word boundaries, longest phrase first; ambiguous names (רחובות, אזור, שדרות, גזר, ...) are translated only as the report's own name or as a whole element.
- Change badge: the explanation and the two absolute numbers are measured after translation and shrink to fit, so they no longer overlap or get clipped in en/ru/ar.
- Dual carriageways were never halved: the ISR_STR `OneWay` field holds the strings "ft", "tf", "2" and "N", which the importer read as numbers. "ft" and "tf" are now mapped, 103,738 segments are flagged dual and the GIS street total drops from 19,517 km to 16,799 km (#136).
- The one-way tag is no longer shown on wide boulevards whose length in the file is well below the GIS length.

### Changed
- Credit: "חישוב צוות ה־GIS ברלב״ד על בסיס שכבת הרחובות של חברת מפה; רחוב דו־מסלולי נספר פעם אחת".
- Street hotspots (per 1,000 m) use lengths from the file, falling back to GIS lengths for streets missing from it (noted under the table). Examples: Holon Kugel 4.4 -> 8.8, Yavne top street changed from Hadror to Nofar.
- Network totals, speed and lane shares stay on the GIS base. The "אורך רחוב" definition and the credit were reworded.
- Database snapshot refreshed (`database/app.sqlite.gz`).

## [1.10.0] - 2026-12-17

Pre-freeze batch (design meeting 16.12.2026). Reviewed by an Opus advisor pass; 12 findings fixed.

### Fixed
- Light injuries in the casualties sidebar now cover 2021 - 2025 (Yavne 99) instead of 2025 only (#39).
- Society chart no longer folds foreigners into "others"; a note states the excluded foreigners and unknown (#61).
- Hotspot, junction, traffic-zone, settlement-matrix and map data count fatal and severe accidents only; duplicate "with casualties" columns removed; light-accident KPI card replaced (#130, #71, #72).
- Young-driver card separates accidents (with % of fatal+severe accidents) from drivers; unexplained national 23% removed (#123, #108, #109).
- Map count text no longer claims "unknown location" for frame-trimmed points (#68).
- Footnotes no longer overflow the page; pages are compacted when needed, including the back page (#35).
- Number direction in the lanes chart (#77).

### Added
- Absolute numbers next to the change badge, with an explanation of what the percentage compares, and a small-numbers caveat (#116, #34, #45, #117).
- Gender infographic, society as a separate card (#118).
- High-commuting flag `meta.highCommuting` (top quartile of casualties living outside the authority, cut-off 38.5%) with asterisk and footnote (#126).
- Zero-only categories are hidden; "אחר / לא ידוע" is placed last (#125, #52).
- Professional definitions and method on the back page; credit to Mapa for street length and map layers (#82, #83, #66, #79, #80, #124, #69, #70, #27, #41).

### Changed
- 103 new fragments translated into en, ru and ar.

## [1.9.0] - 2026-12-17

### Added
- Translation package for a professional translator (#135): `translation/he-ar.xlf` (XLIFF 1.2) and `translation/he-ar.csv` (Excel, UTF-8) with 1,026 Hebrew fragments, the current Arabic draft, the page section and a context sentence; `translation/glossary-he-ar.csv` (30 key terms); `translation/README.md` (Hebrew and Arabic instructions). `npm run i18n:export -- <ar|en|ru>` creates the files and `npm run i18n:import -- <lang> <file.csv|file.xlf> [--dry]` merges a translated file back into `public/i18n/<lang>.json` (keeps joining spaces, warns on leftover Hebrew letters).

### Changed
- Export file names carry the language: `עלון מגמות יבנה - עברית.pdf` (also `- אנגלית`, `- ערבית`, `- רוסית`), for both PDF and PPTX; the year is no longer in the name (#134). Shared helper in `src/shared/filename.ts`.

## [1.8.0] - 2026-12-16

QA review notes and the 16 December 2026 design meeting with the regional safety managers (issues #26-#132).

### Fixed
- Risk-groups page (#101, #102, #105, #106, #113, #115): totals, 65+, 0-19, pedestrians, e-bikes and age shares now come from the person-level file, killed and severely injured only, urban roads, 2021 - 2025 (Yavne: 51 casualties, 14 aged 65+, 48 with known age; date range ends 12/2025). The national ranking counts all 257 authorities (it counted 232), and regional councils no longer get value 0 and rank 1 in the age rankings (they now sum their settlements).
- National rate per 10,000 residents (#42, partly): the denominator is now that year's population sum from `authority_master` instead of a fixed 2024 figure (2025: 1.640). The numerator difference between the accidents table, the injured table and the person-level file is still open.
- Legends now match what is drawn in the age, weekday and hour charts (#56, #110, #111).
- Percentage badge no longer overlaps the 2025 label (#33, #44); intersection-type bars use the same colour per type for the authority and the country and each row sums to exactly 100 (#73, #112).

### Changed
- National-average marker lines are black instead of orange, in charts and legends (#81).
- Trend lines removed from the yearly charts; the percentage-change badge stays (#32, #43).
- Grouped bar charts: category label centred between the two bars and a light-grey separator between categories (#51, #58).
- Wording: no "urban roads" in locality page subtitles (#29, #38); "ההקטלניות" typo (#31); "גבוה מממוצע" with the size of the gap (#36, #46); intersection statement and severe-casualty-rate wording (#37, #47); "קבוצת גיל", "משתמש דרך", severe casualties spelled out, "(מגזר)" removed, two-wheeler list spelled out, residents card scope (#48, #49, #53-#55, #57, #59, #62-#64); "קטלניות וקשות" on the road page (#74); lighting statement (#76); neutral pedestrian titles (#78, #97, #98); "מאפייני התאונה" (#107). Definition of "נפגעים חמור" and "תאונות חמורות" added to the back page. Translations (en, ru, ar) extended to 1,057 fragments, 0 missing.

### Known / open
- `src/client/pptx.ts` still has some of the old titles.
- Lane data (#114): parsing is correct; lanes are recorded for only 15.5% of Yavne's network and the share is mostly junction approaches. A coverage note is still to be added.
- Speed "up to 30" (#23, #75): the accident table has no value below 50; the street-network chart already has the category.

## [1.7.1] - 2026-12-16

### Added
- `CONTRIBUTING.md`: working agreement (every matter is a GitHub issue, the changelog is updated with every change). GitHub issues #1-#13 document the closed releases 1.0.0-1.7.0 and #14-#25 the open items.

## [1.7.0] - 2026-12-16

### Changed
- Detailed age groups throughout the report (12 groups: 0-4, 5-9, 10-14, 15-17, 18-24, 25-34, 35-44, 45-54, 55-64, 65-74, 75-84, 85+) replace the 7 abridged groups: profile age chart, casualty ages, pedestrians, risk groups and the national-ranking age table (`AGE_BANDS` in `insights.ts`; population `pop_bands` re-imported from the CBS single-age file).
- Person-level crash files give age in 5-year groups, so casualties aged 15-19 are split between 15-17 and 18-24 (3/5 and 2/5); noted on the ranking page. Group names (descriptive) added there, with "young elderly / elderly / very old" for 65+ as suggested.
- Ranking page: age table compacted so the notes box fits; pedestrians page 65+ and children (0-14) KPIs recomputed from the new groups.

## [1.6.2] - 2026-12-16

### Added
- Authority file RASHUYOT_PR: new column "translate_ar" (1 = the authority gets a bulletin translated to Arabic; 101 of 257, agreed with the Arabic translator). Stored in `authority_master.translate_ar`, exposed as `meta.arabicBulletin` and shown in the status line of the picker. All other fields and the methodology sheets are unchanged from the previous version.

### Changed
- Arabic names of Tel Aviv-Yafo and Segev Shalom (Shaqib al-Salam) corrected.

## [1.6.1] - 2026-12-15

### Added
- Source `authority_names`: the names of all 257 authorities in English, Arabic and Russian (`source-data/דמוגרפיה/authority_names.csv`, with a confidence flag and note per row). Names come from Hebrew Wikipedia interlanguage links, Wikidata and Wikipedia titles; 63 rows are marked medium/low confidence and need the translator's check (mostly Arabic names of regional councils and West Bank localities).
- Authority names (also with the ב/ל/מ prefix) are translated in the bulletin and the PPTX when a non-Hebrew language is selected; `GET /api/authority-names`.

### Changed
- Comparison marks (national line over the bars) are orange instead of dark blue, legends updated.

## [1.6.0] - 2026-12-15

### Added
- PPTX export in all four languages (text direction, alignment, chart labels and tables follow the picker).
- Merged "geographic mapping" page: accident map, top-10 traffic zones by accidents and an inset thematic map of all zones (replaces the separate map and zones pages).
- "2025 snapshot" and "trends 2021 - 2025" section labels on the roads, pedestrians and accidents pages.
- Dashed group-median line in the peer comparison chart.

### Changed
- The document language always starts as Hebrew; `?lang=` is no longer kept in the address bar (PDF renderer excepted).
- Second translation pass: English and Russian reviewed, Arabic rewritten in spoken Palestinian style (still needs the translator's review).
- Cover logo is shown transparent with a thin white outline.

## [1.5.0] - 2026-12-15

### Added
- Document language picker (Hebrew, English, Arabic, Russian) next to the authority picker; the PDF export follows it (`/api/report/:code/pdf?lang=xx`). Translations are fragment catalogues in `public/i18n/<lang>.json` (list of fragments: `npm run i18n:extract`). English, Arabic and Russian are machine first drafts: Arabic is meant to be reviewed by the professional translator. Names that come from the data (authorities, streets) stay in Hebrew; PPTX export is Hebrew only.
- Source `authority_notes`: comparison-group names (Hebrew and English), classification rules and municipal exceptions from the authority file's methodology sheets (`source-data/דמוגרפיה/RASHUYOT_PR_notes.csv`).
- Boxed "good to know" notes on the comparison and national ranking pages: how groups are formed, the population basis and municipal changes that affect the authority or its group.

### Changed
- The national ranking now covers all 257 authorities (cities, local councils and regional councils), and regional councils are compared within their own groups from the file instead of one regional group. Regional councils also count interurban crashes in their area.

## [1.4.1] - 2026-12-15

### Added
- Central authority file RASHUYOT_PR (257 authorities) loaded as source `authority_master` (+ `authority_groups`), with the source files kept in `source-data/דמוגרפיה`.

### Changed
- Comparison groups for local authorities and cities come from the file's CBS settlement-form groups; per-10,000 rates use its 5-year average population (active years for authorities founded mid-period). Holon severe rate is now 2.29, as in the baseline.

## [1.4.0] - 2026-12-13

Changes from the team review of the bulletin (13.12.2026).

### Added
- Corner arrow on the yearly charts: % change of the latest year against the average of the previous years (green = decrease, red = increase).

### Changed
- Graphics closer to the Holon baseline: white bordered chart cards, a real pastel traffic light (red on top, the authority's quartile enlarged) replacing the quartile squares and the purple, cleaner age-chart labels.
- Population is rounded up by authority size (100 / 1,000 / 2,000 / 2,500) with the methodology footnote, as in the baseline.
- General sources appear once, on the closing page (now also crediting the Ministry of Transport, Gertner Institute, Mapa and the MABA investigations); page footnotes keep only page-specific remarks.
- Pedestrian page: counts of "unknown" next to age, crossing place and crossing manner; KPI squares for 65+ and children; the matrix now shows only who hit pedestrians.

### Removed
- Recommendations and in-depth annex pages (junctions, 65+) until a full GIS integration exists. The code remains in `bulletin.ts`.

## [1.3.2] - 2026-12-13

### Changed
- All 248 authority logos now have a transparent background: white plates and white margins connected to the image border were removed (white details enclosed by the logo itself are kept). The unprocessed files remain in `source-data/לוגו רשויות/_originals`.

## [1.3.1] - 2026-12-13

### Changed
- The bundled database snapshot now ships with every data source already loaded from the files in `source-data/`: the localities file (`bycode 2024`), per-year population (2013-2025, converted to the three-column CSV), and the national-model traffic zones (boundaries and population/employment). After `npm run data:install` nothing has to be uploaded by hand: the "population by year" and "regional council" warnings are gone and the traffic-zones page appears in the bulletin.

## [1.3.0] - 2026-12-13

### Changed
- **Age groups follow Ralbad's official abridged methodology** (7 groups: 0-14, 15-24, 25-34, 35-54, 55-64, 65-74, 75+) everywhere: profile age chart, injured-by-age cards, pedestrian and annex age charts, the age rows of the national ranking and the PPTX. One definition (`AGE_BANDS`) feeds the CBS population import (`pop_bands`), the Superfile person bins and the ranking rates. The detailed 12-group layout needs single years of age, which the Ralbad person file does not contain (5-year bins only), so it is not used.
- Peer-comparison page now uses the reference bulletin's ranked list (place, name, bar, value, population; green best, red worst, blue = the authority) instead of a diverging bar chart.
- Cover and closing page restyled to the reference proportions (larger title, lower wave, credit line, bigger body text).
- The database snapshot in `database/` was rebuilt with the new age bands.

### Fixed
- Age ranges such as "0-14" were displayed reversed ("14-0") in legends and ranking rows; they are now isolated left-to-right.
- National share of residents aged 65+ on the risk-groups page showed 0%.
- Year ranges no longer break across lines.
- PDF export tries every installed Edge/Chrome in turn instead of failing when the first one cannot start headless.

## [1.2.0] - 2026-12-13

### Added
- The data is now part of the repository: `database/app.sqlite.gz` (snapshot of the application database), `source-data/` (GIS layers, CBS demographic files, authority logos, Ralbad files, Superfile, accident PUF files) and `reference/` (the Holon 2026 reference bulletin and generated outputs).
- `src/tools/data-pack.ts` and the scripts `npm run data:install`, `data:unpack`, `data:pack`: files over 90 MB are stored gzip-compressed to stay under GitHub's 100 MB file limit.
- `.gitattributes` for line-ending normalisation.

### Changed
- `.gitignore` no longer excludes data files; only the working copy `data/`, `uploads/`, `node_modules/` and local tooling are ignored.
- `docs/DATA_SOURCES.md` documents the included data and adds a privacy note.

## [1.1.0] - 2026-12-13

Visual alignment of the bulletin with the Holon 2026 reference bulletin, plus the data that was missing from it.

### Added
- **Widget library** (`src/client/widgets.ts`): icon KPI cards, donut gauge, 100% stacked bars, split-column cards, dark summary cards, bullet "insight" cards and key-value grids.
- New charts in `src/client/charts.ts`: `marksChart` (bars with a national marker line), `stackedYears` (fatal on top of severe, with totals and trend line) and `trendColumns`.
- **Profile page:** built-up share of the territory (donut), residential and industrial land area, religion breakdown, share of employed residents who commute out of the authority (with the national value) and the 2020-2024 migration balance.
- **Colourful map** on the profile page: accidents at the same place are merged into one dot coloured by count (green 1, yellow 2-4, red 5+), a dark ring marks a place with a fatal accident, a pale-blue built-up halo, north arrow, 1 km scale bar and an in-page legend.
- **Junction type chart** (signalised / roundabout / other) on the hotspots page, compared with the national figure.
- `src/tools/load-infra.ts`: command-line loader for the roundabout and traffic-signal layers.
- Map data now carries `mpu` (metres per map unit) so the scale bar is accurate.
- PowerPoint export: icon KPI cards on every slide, stacked year charts, and a street/junction split chart when junction-type data is not loaded.

### Changed
- Profile, accidents, casualties, hotspots, road, pedestrians, risk-groups and peer-comparison pages were rebuilt with the new widgets. The extra pages (map, road users, pedestrians in depth, drivers, traffic zones, recommendations, deep-dive appendices) are unchanged.
- Hotspot tables show the top 7 streets and junctions so that the new junction-type card fits on the page; ranks are highlighted.
- Speed limit is shown as three buckets (up to 50, 60, 70+) as 100% stacked bars against the national figure.

### Fixed
- Junction-type data was missing because the roundabout and signal layers had not been loaded into the database.
- Page overflow on the profile and hotspots pages after the redesign.

## [1.0.0] - 2026-11-29

First complete version.

### Added
- On-demand bulletin (11+ pages) for every local authority from a SQLite database, with an autocomplete authority picker.
- **Settings tab** for uploading the yearly data sources (authorities file, accidents table, Hatzav `accid_muni.csv`, GIS street network, traffic zones, localities, ages, roundabouts and signals, points of interest, Superfile), with validation and Hebrew error messages.
- **Quality-control tab** (`npm run qa`): source loading, year continuity, duplicates, coordinates, severity consistency, authority mapping, street-length coverage, traffic-zone calibration, bulletin generation for all authorities and cross-checks against direct table counts.
- **Person-level pages** from the Ralbad "Superfile": road users, pedestrians in depth with a hitter/victim matrix, young and new drivers, hour/weekday and junction control. A `sf_link` table links Superfile rows to accident rows; `src/tools/superfile-to-sqlite.ts` converts the Superfile to an indexed SQLite table.
- **Regional councils:** composed from their localities, with a settlement matrix and inter-urban road hotspots.
- Interactive map (points, heat map, traffic-zone rate / sector / employment views, full-screen zoom).
- Recommendation rules and deep-dive appendices for the two topics where an authority deviates most.
- Finer age groups (0-4 ... 65-74, 75+) and fine-age ranking metrics.
- PDF export (Edge/Chrome via puppeteer-core, 13x21 cm pages) and editable PowerPoint export (native charts, map as image).
- Authority logo downloader (`npm run logos`).

### Fixed (during development)
- PowerPoint dropping spaces next to number ranges and rendering bidi isolates as boxes: all text goes through `iso()` / `guard()`, and the cover subtitle is laid out in two boxes.
- Bars with the same rounded value now have the same height; vertical spacing between bars; purple instead of red in the quartile traffic light.
- Superfile month name corruption (October) handled by a tolerant month parser and a QA check.
- Accident/person joins after the Superfile replaced the legacy injured file.

