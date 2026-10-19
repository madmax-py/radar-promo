@echo off
cd /d "%~dp0"
if not exist .venv (python -m venv .venv && .venv\Scripts\pip install -r requirements.txt)
start "Coletor" .venv\Scripts\python coletor.py --paginas 10 --loop 15
timeout /t 20 >nul
start http://localhost:5000
.venv\Scripts\python app.py
