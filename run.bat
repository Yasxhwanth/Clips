@echo off
title VidDB Studio Launcher
echo ===================================================
echo               Starting VidDB Studio                
echo ===================================================
echo.
echo [1/2] Launching Backend Server on http://localhost:8000 ...
start "VidDB Backend API" cmd /k "cd /d %~dp0backend && python main.py"

echo [2/2] Launching Frontend App on http://localhost:5173 ...
start "VidDB Frontend App" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo ===================================================
echo   VidDB Studio is running!
echo   - Backend:  http://localhost:8000
echo   - Frontend: http://localhost:5173
echo ===================================================
