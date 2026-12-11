@echo off
chcp 65001 >nul
rem Wylacza automatyczna synchronizacje Trenera z GitHubem (zadanie w Harmonogramie zadan).
set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" "%~dp0trener_sync.py" --uninstall
pause
