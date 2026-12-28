@echo off
title DaanSetu Startup

set "ROOT=C:\Users\DELL\Desktop\DaanSetu"

echo Starting DaanSetu Backend...
start "DaanSetu Backend" cmd /k "cd /d %ROOT%\backend && venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000"

timeout /t 4 /nobreak >nul

echo Starting DaanSetu Frontend...
start "DaanSetu Frontend" cmd /k "cd /d %ROOT%\frontend && npm.cmd run dev -- --hostname 127.0.0.1 --port 3001"

timeout /t 10 /nobreak >nul

start "" "http://localhost:3001"

echo DaanSetu startup completed. Keep both server windows open.
pause
