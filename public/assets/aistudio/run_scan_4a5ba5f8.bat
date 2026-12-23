@echo off
cd /d "%~dp0"
python -m mod_server_drawing_sync.cli --snapshot "snapshot.json" --mode scan
pause