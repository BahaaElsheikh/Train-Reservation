@echo off
title RailOpt Setup and Launcher
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-railopt.ps1"
if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] RailOpt failed to start. Check the output above.
    pause
)
