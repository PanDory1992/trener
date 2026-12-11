@echo off
chcp 65001 >nul
rem Trener: automatyczna synchronizacja z GitHubem (main). Uruchom raz; potem Windows co 5 minut
rem sam pobiera to, co Claude wyslal na GitHuba. Log: CodexPedalModes\trener-sync.log
set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" "%~dp0trener_sync.py" --install
echo.
echo Gotowe. Trener bedzie sie sam aktualizowal co 5 minut. Wylaczenie: "Synchronizacja - wylacz.bat".
pause
