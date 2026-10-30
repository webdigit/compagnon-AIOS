@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Ce prototype necessite Node.js 22 ou plus recent.
  pause
  exit /b 1
)
echo Ouvrez http://127.0.0.1:4317 dans votre navigateur.
echo Gardez cette fenetre ouverte. Ctrl+C pour arreter.
node server.mjs
pause
