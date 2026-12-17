// Registry of data sources the user can (re)upload from the Settings tab.
import { importAccidents } from "./importers/accidents.ts";
import { importAuthorities } from "./importers/authorities.ts";
import { importHatzav } from "./importers/hatzav.ts";
import { importStreets } from "./importers/streets.ts";
import { importPopulation } from "./importers/population.ts";
import { importAuthorityMaster } from "./importers/rashuyot.ts";
import { importAuthorityNotes } from "./importers/rashuyot-notes.ts";
import { importAuthorityNames } from "./importers/authority-names.ts";
import { importGis } from "./importers/gis.ts";
import { importStreetLengths } from "./importers/street-lengths.ts";
import { importTazData, importTazZones } from "./importers/taz.ts";
import { importRoundabouts, importSignals } from "./importers/infra.ts";
import { importLocalities } from "./importers/localities.ts";
import { importAges } from "./importers/ages.ts";
import { importInjured, importInvolved } from "./importers/persons.ts";
import { importSuperfile } from "./importers/superfile.ts";
import { POI_KINDS, poiImporter, type PoiKind } from "./importers/poi.ts";

export interface ImportResult {
  rows: number;
  detail?: string;
}

export interface SourceDef {
  id: string;
  label: string;
  owner: string;
  description: string;
  accept: string; // file extensions
  required: boolean;
  usedFor: string;
  cadence: string;
  run: (file: string, filename: string) => Promise<ImportResult>;
}

export const SOURCES: SourceDef[] = [
  {
    id: "authorities",
    label: "קובץ הרשויות המקומיות",
    owner: "הלמ״ס",
    description: "קובץ Excel עם הגיליונות: נתונים פיזיים ונתוני אוכלוסייה, נתוני תקציב, סקרים, הערות ותיקונים. מקור לרשימת הרשויות ולפרופיל.",
    accept: ".xlsx",
    required: true,
    usedFor: "רשימת הרשויות, פרופיל הרשות (עמוד 2), קבוצות השוואה, אוכלוסייה לחישוב שיעורים",
    cadence: "שנתי (עדכון ביולי)",
    run: importAuthorities,
  },
  {
    id: "accidents",
    label: "טבלת אחוד התאונות",
    owner: "רלב״ד / משטרת ישראל / הלמ״ס",
    description: "שורה לכל תאונה (2021 ואילך). עמודות נדרשות: Accident_Id, Locality_Symbol_Code, Total_Killed_Injuries, Total_Severe_Injuries ועוד. קובץ חדש מחליף את הקודם, לכן יש להעלות את כל השנים יחד.",
    accept: ".xlsx,.csv",
    required: true,
    usedFor: "עמודים 3–7 ו־9–10: תאונות, נפגעים, מוקדים, מאפייני דרך, הולכי רגל, דירוג",
    cadence: "שנתי",
    run: importAccidents,
  },
  {
    id: "hatzav",
    label: "נפגעים לפי רשות (accid_muni)",
    owner: "משרד התחבורה, data.gov.il",
    description: "הקובץ accid_muni.csv: סיכום נפגעים לפי רשות, כולל קבוצות סיכון וכלי רכב. מתעדכן מדי חודש.",
    accept: ".csv",
    required: true,
    usedFor: "עמוד 8 (קבוצות סיכון ומשתמשי דרך) ועמוד 10 (דירוג ארצי לפי קבוצת סיכון)",
    cadence: "חודשי",
    run: importHatzav,
  },
  {
    id: "gis",
    label: "רשת הרחובות (GIS)",
    owner: "חברת מפה, קובץ ISR_STR",
    description: "קובץ GeoJSON של רשת הרחובות (ISR_STR.geojson). מקור לשמות הרחובות, למהירות המותרת, למספר הנתיבים ולסוג הרחוב, ולמפות. אורכי הרחובות נלקחים מקובץ אורכי הרחובות (ראו להלן). הקובץ גדול (כ־750MB) והטעינה לוקחת כשתיים־שלוש דקות.",
    accept: ".geojson,.json",
    required: false,
    usedFor: "מפת הרשות, שמות רחובות וצמתים, מהירות מותרת, נתיבים וסוג רחוב (ואורך רחובות, אם לא נטען קובץ האורכים)",
    cadence: "לפי הצורך",
    run: importGis,
  },
  {
    id: "street_lengths",
    label: "אורכי רחובות (streets_by_code_for_city_sum)",
    owner: "הרלב״ד, על בסיס שכבת הרחובות של חברת מפה",
    description: "קובץ Excel (גיליון Streets) עם אורך משוער במטרים לכל רחוב בכל יישוב: city_code, street_code, street_name, estimated_length_m. שורות עם אותו מפתח (יישוב, רחוב) מסוכמות. בלעדיו האורכים נלקחים משכבת ה־GIS.",
    accept: ".xlsx",
    required: false,
    usedFor: "אורך רחוב ותאונות ל־1,000 מ׳ בעמוד 5; אורך רשת הרחובות בעמוד 7",
    cadence: "לפי הצורך",
    run: importStreetLengths,
  },
  {
    id: "streets",
    label: "רשימת הרחובות",
    owner: "הלמ״ס",
    description: "אופציונלי, אם נטענה רשת GIS (היא כוללת שמות רחובות). קובץ CSV עם סמל יישוב, סמל רחוב ושם רחוב; מחליף את השמות שנטענו מה־GIS.",
    accept: ".csv",
    required: false,
    usedFor: "עמוד 5: שמות רחובות וצמתים מובילים",
    cadence: "בערך כל כמה שנים",
    run: importStreets,
  },
  {
    id: "population",
    label: "אוכלוסייה לפי יישוב ושנה",
    owner: "הלמ״ס, קובץ היישובים",
    description: "CSV עם שלוש עמודות: סמל יישוב, שנה, אוכלוסייה. אופציונלי: בלעדיו כל השיעורים מחושבים לפי האוכלוסייה העדכנית ברשות.",
    accept: ".csv",
    required: false,
    usedFor: "שיעורים ל־10,000 תושבים לפי שנה (עמודים 4, 9, 10)",
    cadence: "שנתי",
    run: importPopulation,
  },
  {
    id: "authority_master",
    label: "קובץ הרשויות הארצי (RASHUYOT_PR)",
    owner: "הרלב״ד, חטיבת המידע והמחקר",
    description: "CSV של 257 הרשויות המקומיות: אוכלוסייה 2021-2025, אוכלוסייה לחישוב שיעור ל־10,000 (ממוצע חמש שנים) וקבוצת השוואה לפי צורת יישוב. קובץ העבודה המרכזי לעמודי ההשוואה.",
    accept: ".csv",
    required: false,
    usedFor: "קבוצות השוואה ושיעורים ל־10,000 בעמודי ההשוואה",
    cadence: "שנתי",
    run: importAuthorityMaster,
  },
  {
    id: "authority_notes",
    label: "הערות ושיטת הסיווג של קובץ הרשויות הארצי",
    owner: "הרלב״ד, חטיבת המידע והמחקר",
    description: "CSV שיוצא מגיליונות הסיכום והמתודולוגיה של RASHUYOT_PR: שמות קבוצות ההשוואה (עברית ואנגלית), כללי השיוך וחריגים מוניציפליים. נטען אחרי קובץ הרשויות הארצי.",
    accept: ".csv",
    required: false,
    usedFor: "שמות הקבוצות והערות החריגים בעמודי ההשוואה",
    cadence: "שנתי",
    run: importAuthorityNotes,
  },
  {
    id: "authority_names",
    label: "שמות הרשויות באנגלית, ערבית ורוסית",
    owner: "הרלב״ד, חטיבת המידע והמחקר (איסוף: ויקיפדיה, ויקינתונים ואתרי הרשויות)",
    description: "CSV עם שם כל אחת מ־257 הרשויות בעברית, אנגלית, ערבית ורוסית (authority_code, name_he, name_en, name_ar, name_ru, confidence, note). משמש לתרגום שמות הרשויות בעלון ובמצגת.",
    accept: ".csv",
    required: false,
    usedFor: "שמות הרשויות בעלון בשפות שאינן עברית",
    cadence: "לפי הצורך",
    run: importAuthorityNames,
  },
  {
    id: "taz_zones",
    label: "אזורי תנועה – גבולות",
    owner: "נתיבי ישראל / משרד התחבורה, מודל ארצי",
    description: "קובץ Arzi_Taz (GeoJSON): 1,381 אזורי תנועה. כל תאונה עם מיקום משויכת לאזור התנועה שבו אירעה.",
    accept: ".geojson,.json",
    required: false,
    usedFor: "עמוד אזורי התנועה, מפת הרשות לפי אזורים, מאפייני אוכלוסייה עיקרית",
    cadence: "לפי גרסת המודל",
    run: importTazZones,
  },
  {
    id: "taz_data",
    label: "אזורי תנועה – אוכלוסייה ותעסוקה",
    owner: "נתיבי ישראל / משרד התחבורה, מודל ארצי",
    description: "קובץ arzi (CSV): אוכלוסייה, מועסקים, מגזר (כללי / חרדי / ערבי) וגיל לפי מגדר בכל אזור. האוכלוסייה מכוילת לסך הלמ״ס של הרשות.",
    accept: ".csv",
    required: false,
    usedFor: "שיעורי תאונות לפי אזור, השוואה לפי אוכלוסייה עיקרית, מוקדי תעסוקה במפה",
    cadence: "לפי גרסת המודל",
    run: importTazData,
  },
  {
    id: "roundabouts",
    label: "מעגלי תנועה",
    owner: "משרד התחבורה, data.gov.il",
    description: "roundabout.csv (קואורדינטות X/Y ברשת ישראל החדשה). תאונה בצומת עד 35 מ׳ ממעגל תנועה נספרת כתאונה במעגל.",
    accept: ".csv",
    required: false,
    usedFor: "סוג הצומת: מרומזר / מעגל תנועה / לא מרומזר",
    cadence: "לפי הצורך",
    run: importRoundabouts,
  },
  {
    id: "signals",
    label: "צמתים מרומזרים",
    owner: "משרד התחבורה, data.gov.il",
    description: "traffic_light_jnctn.csv (קואורדינטות X/Y). משלים את שדה הרמזור בתיק התאונה.",
    accept: ".csv",
    required: false,
    usedFor: "סוג הצומת: מרומזר / מעגל תנועה / לא מרומזר",
    cadence: "לפי הצורך",
    run: importSignals,
  },
  {
    id: "superfile",
    label: "קובץ העל – כל המעורבים בתאונות (Superfile)",
    owner: "רלב״ד, חטיבת מידע ומחקר",
    description: "שורה לכל מעורב בתאונות בדרכים עירוניות (2021 ואילך), מפוענח בתוויות: משתמש דרך, חומרת פגיעה, גיל, מגדר, חברה, יישוב מגורים, אופן חצייה, נהג צעיר/חדש, ומאפייני התאונה והצומת. מחליף את קובצי הנפגעים והמעורבים, וממנו נגזרים גם הם.",
    accept: ".xlsx,.csv",
    required: false,
    usedFor: "עמוד משתמשי הדרך והנפגעים: סוג משתמש, גיל ומגדר, חברה, מטריצת פוגע–נפגע, הולכי רגל, נהגים צעירים וחדשים, תושבים מול תושבי חוץ",
    cadence: "שנתי, יחד עם טבלת התאונות",
    run: importSuperfile,
  },
  {
    id: "injured",
    label: "קובץ נפגעים",
    owner: "רלב״ד / משטרת ישראל",
    description: "שורה לכל נפגע: מזהה תאונה, גיל (או קבוצת גיל), חומרת פגיעה, יישוב מגורים, סוג נפגע. העמודות מזוהות לפי שמן; דוח הטעינה מציג איזו עמודה שימשה לכל שדה.",
    accept: ".xlsx,.csv",
    required: false,
    usedFor: "תושבי הרשות מול תושבי חוץ, גיל הנפגעים בחלוקה מפורטת (כולל 75+), השוואת גילאים בין רשויות",
    cadence: "שנתי, יחד עם טבלת התאונות",
    run: importInjured,
  },
  {
    id: "involved",
    label: "קובץ מעורבים",
    owner: "רלב״ד / משטרת ישראל",
    description: "שורה לכל מעורב: מזהה תאונה, סוג מעורב (1 = נהג), גיל, סוג רכב, ותק רישיון (אם קיים).",
    accept: ".xlsx,.csv",
    required: false,
    usedFor: "נהגים צעירים (17–24) ונהגים חדשים, סוג הרכב של המעורבים",
    cadence: "שנתי, יחד עם טבלת התאונות",
    run: importInvolved,
  },
  {
    id: "localities",
    label: "קובץ היישובים (bycode)",
    owner: "הלמ״ס",
    description: "קובץ היישובים השנתי: סמל יישוב, סמל רשות מקומית, אוכלוסייה וקואורדינטות. מאפשר להרכיב מועצה אזורית מהיישובים שלה.",
    accept: ".xlsx",
    required: false,
    usedFor: "עלון מותאם למועצות אזוריות (מטריצת יישובים, דרכים בין־עירוניות בשטח המועצה)",
    cadence: "שנתי",
    run: importLocalities,
  },
  {
    id: "ages",
    label: "אוכלוסייה לפי גיל בודד",
    owner: "הלמ״ס",
    description: "קובץ 'אוכלוסייה לפי יישוב, אזור סטטיסטי וגיל בודד'. מאפשר חלוקת גילאים אחידה בכל העלון, כולל 65–74 ו־75+.",
    accept: ".xlsx",
    required: false,
    usedFor: "התפלגות הגילאים בפרופיל הרשות (כולל 75+), שיעורי נפגעים לפי גיל",
    cadence: "שנתי",
    run: importAges,
  },
  ...(Object.keys(POI_KINDS) as PoiKind[]).map((k) => ({
    id: k,
    label: POI_KINDS[k],
    owner: "data.gov.il / הרשות המקומית",
    description: "CSV עם קואורדינטות: X/Y ברשת ישראל, או lon/lat. אופציונלי: עמודת שם.",
    accept: ".csv",
    required: false,
    usedFor: "ניתוח העומק: תאונות בטווח 150 מ׳ מהנקודות",
    cadence: "לפי הצורך",
    run: poiImporter(k),
  })),
];

export const byId = (id: string) => SOURCES.find((s) => s.id === id);
