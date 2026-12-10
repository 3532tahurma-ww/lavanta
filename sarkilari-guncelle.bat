@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\generate-songs.ps1"
if errorlevel 1 (
  echo.
  echo Hata olustu, songs.json guncellenemedi.
)
echo.
pause
