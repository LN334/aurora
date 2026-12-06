@echo off
rem Run from temp: Chromium sandbox fails inside the repo (0x80000003).
set SRC=%~dp0
set SRC=%SRC:~0,-1%
set DST=%TEMP%\aurora2-run
if not exist "%DST%\shots" mkdir "%DST%\shots"
robocopy "%SRC%\dist" "%DST%\dist" /MIR /R:1 /W:1 /NJH /NJS /NP >nul
robocopy "%SRC%\dist-electron" "%DST%\dist-electron" /MIR /R:1 /W:1 /NJH /NJS /NP >nul
copy /y "%SRC%\index.html" "%DST%\index.html" >nul
copy /y "%SRC%\package.json" "%DST%\package.json" >nul
copy /y "%SRC%\lyric.html" "%DST%\lyric.html" >nul
if not exist "%DST%\node_modules" mklink /J "%DST%\node_modules" "%SRC%\node_modules" >nul
if not exist "%DST%\vendor" mklink /J "%DST%\vendor" "%SRC%\vendor" >nul
cd /d "%DST%"
set ELECTRON_RUN_AS_NODE=
node_modules\electron\dist\electron.exe . %*
echo EXIT=%ERRORLEVEL%
robocopy "%DST%\shots" "%SRC%\shots" /NJH /NJS /NP >nul
