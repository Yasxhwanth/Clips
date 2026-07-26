@echo off
echo Starting FootageOS Backend Server...
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat
python main.py
