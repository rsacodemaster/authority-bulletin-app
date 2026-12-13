# Data sources

The repository includes the data the application runs on:

| Folder | Content |
|---|---|
| `database/app.sqlite.gz` | Snapshot of the application database (`data/app.sqlite`), gzip-packed |
| `source-data/GIS ותשתיות/` | GIS and infrastructure layers: street network `ISR_STR.geojson.gz`, traffic zones, roundabouts, traffic signals, `accid_muni.csv`, traffic counts, statistical areas, etc. |
| `source-data/דמוגרפיה/` | CBS demographic files (localities, population by single year of age, local authorities) |
| `source-data/לוגו רשויות/` | Normalised authority logos (`<code>_<name>.png`), originals and the source index |
| `source-data/רלבד/` | Ralbad working files |
| `source-data/קבצי למס PUF/` | CBS accident public-use files (PUF) and dictionaries |
| `source-data/Tests/` | Earlier quality-control reports |
| `source-data/Superfile 2021-2025.xlsx`, `.sqlite` | Ralbad "Superfile": one row per person involved in an urban-road accident, 2021-2025 |
| `source-data/קטלוג_קבצים_עלון_רשותי.xlsx` | Catalogue of the files used by the bulletin |
| `reference/` | The reference bulletin (Holon 2026) and the generated outputs |

Files larger than 90 MB are stored gzip-compressed (`*.gz`) because GitHub rejects files over 100 MB.

## Getting started with the included data

```bash
npm install
npm run data:install    # unpacks every *.gz and installs database/app.sqlite as data/app.sqlite
npm start
```

`npm run data:unpack` only unpacks the `.gz` files (needed before re-importing the street network from `source-data`); `npm run data:pack` re-packs files over 90 MB before a commit.

> **Privacy note.** The Superfile and the accident table contain one record per person or accident (age, sex, injury severity, location). Accident identifiers in the Superfile are fictitious and coordinates are displaced by a few metres by Ralbad, but the files should still be treated as sensitive when combined with other sources.

## Sources and what they feed

| Id | File | Origin | Required | Used for |
|---|---|---|---|---|
| `authorities` | Local authorities file (xlsx) | Israel Central Bureau of Statistics (CBS) | yes | Profile, comparison groups, population, land use, commuting, religion, migration |
| `accidents` | Unified accidents table, all years (xlsx/csv) | National Road Safety Authority (Ralbad), from Israel Police data | yes | Accident, casualty, hotspot, road and pedestrian pages |
| `hatzav` | `accid_muni.csv` | Ministry of Transport "Hatzav", data.gov.il | yes | Risk groups and national ranking |
| `gis` | `ISR_STR.geojson` (about 700 MB) | GISrael | no | Map, street names, street length, speed limit and lanes |
| `streets` | Street list (csv) | CBS | no | Street names |
| `population` | Locality, year, population (csv) | CBS | no | Rates per 10,000 residents by year |
| `taz_zones`, `taz_data` | `Arzi_Taz_v090.geojson`, `arzi_v090.csv` | National Transport Model, Netivei Israel | no | Traffic-zone maps and page |
| `roundabouts`, `signals` | `roundabout.csv`, `traffic_light_jnctn.csv` | Ministry of Transport, data.gov.il (ITM X/Y) | no | Junction type: signalised, roundabout, other |
| `localities` | Localities file (bycode, xlsx) | CBS | no | Regional councils |
| `ages` | Population by locality, statistical area and single year of age | CBS | no | Unified age bands incl. 65-74 and 75+ |
| `superfile` | Ralbad Superfile (xlsx, sheet `Superfile` plus dictionary) | Ralbad | no (recommended) | Road users, pedestrians in depth, drivers and time pages |
| `injured`, `involved` | Injured and involved files | Ralbad | no | Residents vs non-residents, young drivers (derived from the Superfile when it is loaded) |
| `poi_schools`, `poi_bus`, `poi_elderly`, `poi_leisure` | CSV with X/Y or lon/lat | various | no | Deep-dive: accidents within 150 m of points of interest |

## Yearly update

1. Open the **Settings** tab.
2. Drop the new file on the matching source; it replaces the previous one.
3. The file is validated on upload (required columns, file type); errors are shown in Hebrew with the columns that were found.
4. Run the **Quality control** tab and compare to the previous year.
5. To refresh the snapshot in the repository: copy `data/app.sqlite` to `database/`, run `npm run data:pack`, commit.

## Field codes used

| Field | Meaning |
|---|---|
| `Accident_Severity_Code` | 811 fatal, 812 severe, 813 light |
| `Is_Urban` | 1 = urban road; authority = `Locality_Symbol_Code` |
| `Accident_Type_Code` | 1369 = pedestrian injury |
| `Cross_Point_Code` | 3-4 at a crossing, 1-2 not at a crossing |
| `Day_Night_Code` / `Light_Code` | 5 = darkness / 1242 = street lighting worked |
| `Permitt_Speed_Code` | 1 = up to 50, 2 = 60, 3+ = 70 or more |

See the main [README](../README.md) for how each figure is computed.
