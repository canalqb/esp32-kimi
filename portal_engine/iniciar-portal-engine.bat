@echo off
setlocal
cd /d "%~dp0.."
python -c "import fastapi, uvicorn, playwright, cryptography, mcp, requests" 2>nul
if errorlevel 1 (
  echo Instalando dependencias do Portal Engine...
  python -m pip install -r portal_engine\requirements.txt
)
echo CanalQb Portal Engine - servico automatico em http://127.0.0.1:8790
echo (instala o autostart do Windows na primeira execucao e inicia o servico)
python -m portal_engine service --install-autostart --host 127.0.0.1 --port 8790
endlocal
