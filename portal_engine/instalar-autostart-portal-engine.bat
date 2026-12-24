@echo off
setlocal
cd /d "%~dp0.."
python -m portal_engine service --install-only --host 127.0.0.1 --port 8790
endlocal
