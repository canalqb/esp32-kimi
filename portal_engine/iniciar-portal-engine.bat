@echo off
setlocal
cd /d "%~dp0.."
echo CanalQb Portal Engine - API local em http://127.0.0.1:8787
python -m portal_engine serve --host 127.0.0.1 --port 8787
endlocal
