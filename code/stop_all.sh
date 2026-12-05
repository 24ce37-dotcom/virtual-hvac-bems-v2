#!/usr/bin/env bash
# stop_all.sh
# Stops any components that start_all.sh launched in background-fallback
# mode (i.e., when no terminal emulator was available). Safe to run even
# if nothing is running — it just skips missing PID files.

cd "$(dirname "$0")"

for name in broker sensor edge dashboard; do
    pidfile=".$name.pid"
    if [ -f "$pidfile" ]; then
        pid=$(cat "$pidfile")
        if kill -0 "$pid" 2>/dev/null; then
            kill "$pid" 2>/dev/null
            echo "Stopped $name (PID $pid)"
        fi
        rm -f "$pidfile"
    fi
done

echo "Done. (If components were launched in separate terminal windows"
echo "instead, just close those windows or press Ctrl+C in each.)"
