# Data sources

**No data is included in this repository.** The database (`data/`), the uploads folder and all input files are excluded by `.gitignore`: several sources contain person-level accident records that must not be published. To run the application you load your own copy of the files through the Settings tab (or `npm run seed`).

| Id | File | Origin | Required | Used for |
|---|---|---|---|---|
| `authorities` | Local authorities file (xlsx) | Israel Central Bureau of Statistics (CBS) | yes | Profile, comparison groups, population, land use, commuting, religion, migration |
| `accidents` | Unified accidents table, all years (xlsx/csv) | National Road Safety Authority (Ralbad), from Israel Police data | yes | Accident, casualty, hotspot, road and pedestrian pages |
| `hatzav` | `accid_muni.csv` | Ministry of Transport "Hatzav", data.gov.il | yes | Risk groups and national ranking |
| `gis` | `ISR_STR.geojson` (about 750 MB) | GISrael | no | Map, street names, street length, speed limit and lanes |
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

