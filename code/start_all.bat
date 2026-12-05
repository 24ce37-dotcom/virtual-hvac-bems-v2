@echo off
setlocal
cd /d "%~dp0"

REM Ensure Python 3.11, Node.js, and Mosquitto are on PATH for this session and child windows
if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" (
    set "PATH=%LOCALAPPDATA%\Programs\Python\Python311;%LOCALAPPDATA%\Programs\Python\Python311\Scripts;%PATH%"
)
if exist "C:\Program Files\nodejs\node.exe" (
    set "PATH=C:\Program Files\nodejs;%PATH%"
)
if exist "C:\Program Files\mosquitto\mosquitto.exe" (
    set "PATH=C:\Program Files\mosquitto;%PATH%"
)

echo ============================================================
echo   Virtual HVAC ^& Building Energy Management System
echo   Edge AI Digital Twin Simulation Launcher (Windows)
echo ============================================================
echo.

REM --- Train the model if it hasn't been trained yet ---
if not exist "edge_ai_model.pkl" (
    echo [1/5] No trained model found. Training now...
    python train_model.py
    if errorlevel 1 (
        echo.
        echo ERROR: Model training failed. Check that Python and the
        echo packages in requirements.txt are installed:
        echo     pip install -r requirements.txt
        pause
        exit /b 1
    )
) else (
    echo [1/5] Trained Edge AI model found. Skipping training.
)
echo.

echo [2/5] Starting Mosquitto broker (MQTT 1883 + WebSockets 9001)...
netstat -ano | findstr ":1883 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo       Port 1883 is already active ^(Windows Mosquitto Service^).
    echo       Starting WebSocket bridge on port 9001...
    start "1 - Mosquitto WebSocket Bridge (9001)" cmd /k mosquitto -c mosquitto_ws_only.conf -v
) else (
    start "1 - Mosquitto Broker (MQTT + WebSocket)" cmd /k mosquitto -c mosquitto_ws.conf -v
)
timeout /t 2 /nobreak >nul

echo [3/5] Starting simulated HVAC sensors...
start "2 - Sensor Simulator" cmd /k python sensor_simulator.py
timeout /t 2 /nobreak >nul

echo [4/5] Starting Edge AI inference ^& Auto/Manual Control Engine...
start "3 - Edge AI Inference" cmd /k python edge_inference.py
timeout /t 2 /nobreak >nul

echo [5/5] Starting High-End Graphical Digital Twin UI (http://localhost:3000)...
if exist "..\hvac-nextjs-ui\package.json" (
    start "4 - HVAC Digital Twin UI" /D "..\hvac-nextjs-ui" cmd /k npm.cmd run dev
) else if exist "hvac-nextjs-ui\package.json" (
    start "4 - HVAC Digital Twin UI" /D "hvac-nextjs-ui" cmd /k npm.cmd run dev
)
timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"

echo.
echo ============================================================
echo   All components launched (Mosquitto + Sensors + Edge AI + Digital Twin UI).
echo   Graphical Digital Twin UI is live at: http://localhost:3000
echo ============================================================
pause
