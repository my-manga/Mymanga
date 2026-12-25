@echo off
setlocal
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Installation de Node...
  winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
  echo.
  echo Ferme cette fenetre, puis relance ce fichier.
  pause
  exit /b 1
)
call npm install --no-fund --no-audit
if errorlevel 1 goto erreur
call npm run -s setup
if errorlevel 1 goto erreur
pause
exit /b 0
:erreur
echo.
echo Quelque chose a bloque. Copie le message ci-dessus, sans le mot de passe.
pause
exit /b 1
