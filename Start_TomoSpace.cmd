@echo off
setlocal
cd /d "%~dp0"
where py.exe >nul 2>nul
if errorlevel 1 (
  python desktop.py %*
) else (
  py -3 desktop.py %*
)
if errorlevel 1 pause
