@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "setup.ps1" (
  echo Спочатку розпакуй увесь архів, а потім запусти DotaCraft.cmd з розпакованої папки.
  echo Unzip the whole archive first, then run DotaCraft.cmd from the unzipped folder.
  pause
  exit /b 1
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
if errorlevel 1 pause
