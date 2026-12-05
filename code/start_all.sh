#!/usr/bin/env bash
# start_all.sh
# One-click launcher for macOS / Linux.
# Tries to open a separate terminal window per component (like the
# Windows .bat does). If no supported terminal emulator is found, it
# falls back to running everything in the background with logs, and
# writes stop_all.sh's PID file so you can stop it all cleanly.

set -e
cd "$(dirname "$0")"

echo "============================================================"
echo "  Virtual HVAC & Building Energy Management System"
echo "  One-click launcher (macOS/Linux)"
echo "============================================================"
echo

# --- Train the model if it hasn't been trained yet ---
if [ ! -f "edge_ai_model.pkl" ]; then
    echo "[1/5] No trained model found. Training now..."
    python3 train_model.py
else
    echo "[1/5] Trained model found. Skipping training."
fi
echo

# --- Ask which dashboard to use ---
echo "Which dashboard do you want to use?"
echo "  1 = Streamlit  (python-based, opens in browser automatically)"
echo "  2 = HTML       (control panel, needs WebSocket broker)"
read -p "Enter 1 or 2: " DASH_CHOICE
echo

if [ "$DASH_CHOICE" = "2" ]; then
    BROKER_CMD="mosquitto -c mosquitto_ws.conf -v"
else
    BROKER_CMD="mosquitto -v"
fi

OS_NAME="$(uname -s)"

run_in_new_terminal () {
    local title="$1"
    local cmd="$2"

    if [ "$OS_NAME" = "Darwin" ]; then
        osascript -e "tell application \"Terminal\" to do script \"cd '$(pwd)'; $cmd\""
    elif command -v gnome-terminal >/dev/null 2>&1; then
        gnome-terminal --title="$title" -- bash -c "$cmd; exec bash"
    elif command -v xterm >/dev/null 2>&1; then
        xterm -T "$title" -e bash -c "$cmd; exec bash" &
    else
        return 1
    fi
    return 0
}

echo "[2/5] Starting Mosquitto broker..."
if ! run_in_new_terminal "1 - Mosquitto Broker" "$BROKER_CMD"; then
    FALLBACK=1
fi
sleep 2

if [ -z "$FALLBACK" ]; then
    echo "[3/5] Starting simulated sensors..."
    run_in_new_terminal "2 - Sensor Simulator" "python3 sensor_simulator.py"
    sleep 2

    echo "[4/5] Starting Edge AI inference..."
    run_in_new_terminal "3 - Edge AI Inference" "python3 edge_inference.py"
    sleep 2

    if [ "$DASH_CHOICE" = "2" ]; then
        echo "[5/5] Opening dashboard.html in your default browser..."
        sleep 2
        if command -v open >/dev/null 2>&1; then open dashboard.html
        elif command -v xdg-open >/dev/null 2>&1; then xdg-open dashboard.html
        fi
    else
        echo "[5/5] Starting Streamlit dashboard..."
        run_in_new_terminal "4 - Streamlit Dashboard" "streamlit run dashboard.py"
    fi

    echo
    echo "============================================================"
    echo "  All components launched in separate terminal windows."
    echo "  Close those windows (or Ctrl+C inside each) to stop them."
    echo "============================================================"

else
    echo "No supported terminal emulator found (gnome-terminal/xterm/Terminal.app)."
    echo "Falling back to running everything in the background with logs..."
    echo

    mkdir -p logs
    $BROKER_CMD > logs/broker.log 2>&1 &
    echo $! > .broker.pid
    sleep 2

    echo "[3/5] Starting simulated sensors..."
    python3 sensor_simulator.py > logs/sensor.log 2>&1 &
    echo $! > .sensor.pid
    sleep 2

    echo "[4/5] Starting Edge AI inference..."
    python3 edge_inference.py > logs/edge.log 2>&1 &
    echo $! > .edge.pid
    sleep 2

    if [ "$DASH_CHOICE" = "2" ]; then
        echo "[5/5] dashboard.html is a static file — open it manually in your browser."
    else
        echo "[5/5] Starting Streamlit dashboard..."
        streamlit run dashboard.py > logs/dashboard.log 2>&1 &
        echo $! > .dashboard.pid
    fi

    echo
    echo "============================================================"
    echo "  All components running in the background."
    echo "  Logs are in the 'logs/' folder."
    echo "  Run ./stop_all.sh to stop everything."
    echo "============================================================"
fi
