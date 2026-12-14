@echo off
python "%~dp0TomoSpace.py" %*
if errorlevel 1 pause
