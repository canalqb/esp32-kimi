@echo off
cd /d "%~dp0"
echo Iniciando Agente Auxiliar Local Bluetooth em http://127.0.0.1:8769 ...
python bt-local-agent.py --port 8769
echo.
echo Agente encerrado. Pressione qualquer tecla para fechar.
pause >nul
