@echo off
cd /d "%~dp0"
python TomoSpace.py
if errorlevel 1 pause
