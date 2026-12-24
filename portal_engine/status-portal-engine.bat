@echo off
setlocal
cd /d "%~dp0.."
python -m portal_engine service --status
endlocal
