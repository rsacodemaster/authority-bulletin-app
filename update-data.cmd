@echo off
chcp 65001 >nul
rem Loads the data sources added in 11/2026 and runs quality control. Re-run after replacing any of these files.
cd /d "%~dp0"
call npm install
call npm run seed -- taz_zones "..\GIS ותשתיות\משרד התחבורה\Arzi_Taz_v090.geojson"
call npm run seed -- taz_data "..\GIS ותשתיות\משרד התחבורה\arzi_v090.csv"
call npm run seed -- roundabouts "..\GIS ותשתיות\roundabout.csv"
call npm run seed -- signals "..\GIS ותשתיות\traffic_light_jnctn.csv"
call npm run seed -- localities "..\דמוגרפיה\bycode 2024.xlsx"
call npm run seed -- ages "..\דמוגרפיה\אוכלוסייה לפי יישוב, אזור סטטיסטי וגיל בודד - סוף 2023.xlsx"
echo Loading the street network (about 2-3 minutes)...
call npm run seed -- gis "..\GIS ותשתיות\שכבות GIS\ISR_STR.geojson"
call npm run qa
echo.
echo Done. Run start.cmd to open the app.
pause
