#!/usr/bin/env bash
cd "$(dirname "$0")"
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -r requirements.txt; }
.venv/bin/python coletor.py --paginas 10 --loop 15 &
sleep 20; (xdg-open http://localhost:5000 || open http://localhost:5000) 2>/dev/null &
.venv/bin/python app.py
