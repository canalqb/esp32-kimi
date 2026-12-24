@echo off
setlocal
cd /d "%~dp0.."
where python >nul 2>nul
if %errorlevel%==0 (
  python ferramentas\mcp_oauth_relay.py %*
) else (
  py -3 ferramentas\mcp_oauth_relay.py %*
)
if errorlevel 1 pause
