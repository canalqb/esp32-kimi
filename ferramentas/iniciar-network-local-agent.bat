@echo off
cd /d "%~dp0"
echo Iniciando Agente Local de Rede (Wi-Fi/LAN do dispositivo) em http://127.0.0.1:8775 ...
echo Dica Windows: ative Localizacao e, se necessario, execute como administrador para o netsh wlan.
python network-local-agent.py --port 8775
echo.
echo Agente encerrado. Pressione qualquer tecla para fechar.
pause >nul
