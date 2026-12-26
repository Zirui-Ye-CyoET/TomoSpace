@echo off
setlocal
if not exist "%LOCALAPPDATA%\TomoSpace-Bridge.json" (
  echo Run TomoSpace-Bridge.cmd first to set up your SSH host.
  pause
  exit /b 1
)
start "" powershell.exe -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0TomoSpace-Bridge.ps1" -Batch
