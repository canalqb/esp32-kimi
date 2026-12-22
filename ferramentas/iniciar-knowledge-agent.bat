@echo off
cd /d "%~dp0.."
echo Iniciando Knowledge Agent (manuais tecnicos) em http://0.0.0.0:8772 ...
python ferramentas\knowledge-agent.py --serve --host 0.0.0.0 --port 8772
echo.
echo Knowledge Agent encerrado. Pressione qualquer tecla para fechar.
pause >nul
