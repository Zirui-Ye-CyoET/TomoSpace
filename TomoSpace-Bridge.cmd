@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0TomoSpace-Bridge.ps1" %*
if errorlevel 1 pause
