@echo off
setlocal
cd /d "%~dp0"
where py.exe >nul 2>nul
if errorlevel 1 (
  python desktop.py --workspace "%USERPROFILE%\TomoSpace-Demo" "Demo\*.mrc"
) else (
  py -3 desktop.py --workspace "%USERPROFILE%\TomoSpace-Demo" "Demo\*.mrc"
)
if errorlevel 1 pause
