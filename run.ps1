Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "              Starting VidDB Studio                " -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host ""

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition

Write-Host "[1/2] Launching Backend Server on http://localhost:8000..." -ForegroundColor Yellow
Start-Process cmd -ArgumentList "/k cd /d `"$ScriptDir\backend`" && python main.py"

Write-Host "[2/2] Launching Frontend App on http://localhost:5173..." -ForegroundColor Yellow
Start-Process cmd -ArgumentList "/k cd /d `"$ScriptDir\frontend`" && npm run dev"

Write-Host ""
Write-Host "===================================================" -ForegroundColor Green
Write-Host "  VidDB Studio is running!" -ForegroundColor Green
Write-Host "  - Backend:  http://localhost:8000" -ForegroundColor Green
Write-Host "  - Frontend: http://localhost:5173" -ForegroundColor Green
Write-Host "===================================================" -ForegroundColor Green
