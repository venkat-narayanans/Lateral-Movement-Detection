@echo off
setlocal
cd /d "%~dp0"

title LMD Dashboard Launcher
echo ========================================================
echo   LMD Lateral Movement Analytics - One-Click Launcher
echo ========================================================
echo.

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at .venv\Scripts\python.exe
    pause
    exit /b 1
)

if not exist "data\processed\dashboard\manifest.json" (
    echo [ERROR] Dashboard export missing at data\processed\dashboard\manifest.json
    echo Run: .venv\Scripts\python.exe scripts\build_dashboard_v2.py
    pause
    exit /b 1
)

if not exist "frontend\.next\BUILD_ID" (
    echo [INFO] Production frontend build not found. Building now...
    call npm --prefix frontend run build
    if errorlevel 1 (
        echo [ERROR] Frontend build failed.
        pause
        exit /b 1
    )
)

echo [1/3] Starting Backend API on http://127.0.0.1:8000 ...
start "LMD Backend API (port 8000)" cmd /k "cd /d "%~dp0" && .venv\Scripts\python.exe scripts\run_dashboard_api.py --speed 20"

echo [2/3] Starting Frontend Server on http://localhost:3000 ...
start "LMD Frontend (port 3000)" cmd /k "cd /d "%~dp0" && npm --prefix frontend run start"

echo [3/3] Waiting for servers to initialize...
timeout /t 4 /nobreak >nul

echo Opening http://localhost:3000 in your default browser...
start "" "http://localhost:3000"

echo.
echo Both servers are running in separate windows:
echo   - Backend  : http://127.0.0.1:8000
echo   - Frontend : http://localhost:3000
echo   - 3D Twin  : http://localhost:3000/twin
echo.
echo To stop the dashboard, simply close those two terminal windows.
echo.
pause
