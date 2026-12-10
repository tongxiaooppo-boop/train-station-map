@echo off
rem Build data from this PC (Taiwan IP), upload it as the backup Release "data-latest", then trigger publish.
rem GitHub Actions also fetches daily; if ODS ever blocks non-Taiwan IPs, Actions falls back to this backup.
cd /d "%~dp0"

echo [1/5] git pull
git pull --rebase
if errorlevel 1 goto fail

if not exist node_modules (
  echo installing packages ...
  call npm ci
  if errorlevel 1 goto fail
)

echo [2/5] download and build data (about 3-5 minutes)
call npm run data
if errorlevel 1 goto fail

echo [3/5] validate
node -e "const fs=require('fs');const s=JSON.parse(fs.readFileSync('public/data/stations.json'));const t=fs.readdirSync('public/data/timetable');if(s.length<240||t.length<5){console.error('too few: stations='+s.length+' timetables='+t.length);process.exit(1)}console.log('ok stations='+s.length+' timetables='+t.length)"
if errorlevel 1 goto fail

echo [4/5] upload backup Release data-latest
if not exist data\cache mkdir data\cache
tar -czf data\cache\data.tar.gz -C public data
if errorlevel 1 goto fail
gh release view data-latest >nul 2>&1
if errorlevel 1 gh release create data-latest --title "data-latest" --notes "Backup data built from a Taiwan PC. Used by Actions only when ODS cannot be reached."
gh release upload data-latest data\cache\data.tar.gz --clobber
if errorlevel 1 goto fail

echo [5/5] trigger publish
gh workflow run build-and-deploy
echo Done.
goto end

:fail
echo.
echo FAILED. Nothing was published. Scroll up to see the reason.

:end
rem pass "nopause" as the first argument to run unattended (e.g. from the shutdown backup)
if /i not "%~1"=="nopause" pause
