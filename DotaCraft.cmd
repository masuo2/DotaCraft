@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist ".env" (
  node --env-file=.env server.mjs
) else (
  node server.mjs
)
if errorlevel 1 pause
