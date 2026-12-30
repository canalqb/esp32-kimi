@echo off
cd /d "%~dp0.."
echo Iniciando Central Universal de Equipamentos em http://127.0.0.1:8795 ...
python -m central_equipamentos serve
pause
