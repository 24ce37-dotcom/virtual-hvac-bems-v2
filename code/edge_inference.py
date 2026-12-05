"""
edge_inference.py
-------------------
Plays the role of: Virtual Data Acquisition Gateway + Edge AI Inference
Engine + HVAC Control Logic + Simulated Actuators (supporting both
AUTOMATIC Edge AI mode and MANUAL Override mode).

What it does:
1. Subscribes to the sensor topic published by sensor_simulator.py (hvac/sensors/data)
2. Subscribes to manual/auto mode & override commands from the graphical front-end (hvac/command/override)
3. In AUTO mode: runs the trained model (edge_ai_model.pkl) to get a cooling_demand score
   and converts that score into simulated actuator states (compressor, damper, fan)
4. In MANUAL mode: applies the operator's manual compressor, damper, and fan overrides
5. Estimates energy consumption for that time-step and logs everything to SQLite (hvac_log.db)
6. Publishes the full control & telemetry state back to MQTT (hvac/control/state)
"""

import json
import sqlite3
from datetime import datetime

import joblib
import pandas as pd
import paho.mqtt.client as mqtt

BROKER_HOST = "localhost"
BROKER_PORT = 1883
SENSOR_TOPIC = "hvac/sensors/data"
CONTROL_TOPIC = "hvac/control/state"
OVERRIDE_TOPIC = "hvac/command/override"
MODEL_PATH = "edge_ai_model.pkl"
DB_PATH = "hvac_log.db"

# Simulated hardware power ratings (Watts) used to estimate energy use
COMPRESSOR_RATED_W = 1500
FAN_RATED_W = 150

bundle = joblib.load(MODEL_PATH)
model = bundle["model"]
FEATURES = bundle["features"]

# Runtime control state (updated via MQTT hvac/command/override from UI)
SYSTEM_STATE = {
    "mode": "AUTO",            # "AUTO" or "MANUAL"
    "manual_compressor": 0,    # 0 or 1
    "manual_damper_pct": 50.0, # 0 - 100
    "manual_fan_pct": 60.0,    # 0 - 100
    "env_override": False,     # True when user tests custom environment sliders
    "custom_temp": 26.5,
    "custom_humidity": 55.0,
    "custom_occupancy": 1,
}


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS hvac_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT,
            temperature REAL,
            humidity REAL,
            occupancy INTEGER,
            cooling_demand REAL,
            compressor_on INTEGER,
            damper_pct REAL,
            fan_speed_pct REAL,
            energy_w REAL
        )
    """)
    conn.commit()
    return conn


def decide_actuators(cooling_demand: float):
    """Control logic: either Edge AI Automatic mode or Operator Manual Override."""
    if SYSTEM_STATE["mode"] == "MANUAL":
        compressor_on = int(bool(SYSTEM_STATE["manual_compressor"]))
        damper_pct = round(float(SYSTEM_STATE["manual_damper_pct"]), 1)
        fan_speed_pct = round(float(SYSTEM_STATE["manual_fan_pct"]), 1)
    else:
        compressor_on = 1 if cooling_demand > 0.45 else 0
        damper_pct = round(cooling_demand * 100, 1)
        fan_speed_pct = round(min(100, cooling_demand * 120), 1)

    energy_w = (compressor_on * COMPRESSOR_RATED_W) + (fan_speed_pct / 100 * FAN_RATED_W)
    return compressor_on, damper_pct, fan_speed_pct, round(energy_w, 1)


def process_and_publish(client, conn, data):
    row = {f: data[f] for f in FEATURES}
    cooling_demand = float(model.predict(pd.DataFrame([row])[FEATURES])[0])
    cooling_demand = max(0.0, min(1.0, cooling_demand))

    compressor_on, damper_pct, fan_speed_pct, energy_w = decide_actuators(cooling_demand)

    conn.execute(
        """INSERT INTO hvac_log
           (timestamp, temperature, humidity, occupancy, cooling_demand,
            compressor_on, damper_pct, fan_speed_pct, energy_w)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            data["timestamp"], data["temperature"], data["humidity"], data["occupancy"],
            round(cooling_demand, 3), compressor_on, damper_pct, fan_speed_pct, energy_w,
        ),
    )
    conn.commit()

    control_msg = {
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "mode": SYSTEM_STATE["mode"],
        "temperature": data["temperature"],
        "humidity": data["humidity"],
        "occupancy": data["occupancy"],
        "cooling_demand": round(cooling_demand, 3),
        "compressor_on": bool(compressor_on),
        "damper_pct": damper_pct,
        "fan_speed_pct": fan_speed_pct,
        "estimated_power_w": energy_w,
    }
    client.publish(CONTROL_TOPIC, json.dumps(control_msg))

    print(f"[edge_inference][{SYSTEM_STATE['mode']}] T={data['temperature']}C H={data['humidity']}% Occ={data['occupancy']} "
          f"-> AI_demand={cooling_demand:.2f} compressor={'ON' if compressor_on else 'off'} "
          f"damper={damper_pct}% fan={fan_speed_pct}% power~{energy_w}W")


def on_connect(client, userdata, flags, rc):
    print(f"[edge_inference] Connected to broker (rc={rc}). Subscribing to '{SENSOR_TOPIC}' and '{OVERRIDE_TOPIC}'")
    client.subscribe(SENSOR_TOPIC)
    client.subscribe(OVERRIDE_TOPIC)


def on_message(client, userdata, msg):
    conn = userdata["conn"]
    try:
        payload = json.loads(msg.payload.decode())
    except Exception:
        return

    if msg.topic == OVERRIDE_TOPIC:
        if "mode" in payload:
            SYSTEM_STATE["mode"] = "MANUAL" if str(payload["mode"]).upper() == "MANUAL" else "AUTO"
        if "compressor_on" in payload:
            SYSTEM_STATE["manual_compressor"] = 1 if payload["compressor_on"] else 0
        if "damper_pct" in payload:
            SYSTEM_STATE["manual_damper_pct"] = float(payload["damper_pct"])
        if "fan_speed_pct" in payload:
            SYSTEM_STATE["manual_fan_pct"] = float(payload["fan_speed_pct"])
        if "env_override" in payload:
            SYSTEM_STATE["env_override"] = bool(payload["env_override"])
        if "temperature" in payload:
            SYSTEM_STATE["custom_temp"] = float(payload["temperature"])
        if "humidity" in payload:
            SYSTEM_STATE["custom_humidity"] = float(payload["humidity"])
        if "occupancy" in payload:
            SYSTEM_STATE["custom_occupancy"] = int(payload["occupancy"])

        print(f"[edge_inference] Mode/Override updated -> {SYSTEM_STATE['mode']} "
              f"(Comp={SYSTEM_STATE['manual_compressor']}, Damper={SYSTEM_STATE['manual_damper_pct']}%, Fan={SYSTEM_STATE['manual_fan_pct']}%)")

        # Immediately trigger a decision update so the UI gets instant feedback
        now = datetime.now()
        hour = now.hour + now.minute / 60.0
        synthetic_data = {
            "timestamp": now.isoformat(timespec="seconds"),
            "hour_of_day": round(hour, 2),
            "temperature": SYSTEM_STATE["custom_temp"],
            "humidity": SYSTEM_STATE["custom_humidity"],
            "occupancy": SYSTEM_STATE["custom_occupancy"],
        }
        process_and_publish(client, conn, synthetic_data)
        return

    if msg.topic == SENSOR_TOPIC:
        if SYSTEM_STATE["env_override"]:
            payload["temperature"] = SYSTEM_STATE["custom_temp"]
            payload["humidity"] = SYSTEM_STATE["custom_humidity"]
            payload["occupancy"] = SYSTEM_STATE["custom_occupancy"]
        else:
            SYSTEM_STATE["custom_temp"] = payload["temperature"]
            SYSTEM_STATE["custom_humidity"] = payload["humidity"]
            SYSTEM_STATE["custom_occupancy"] = payload["occupancy"]
        process_and_publish(client, conn, payload)


def main():
    conn = init_db()
    client = mqtt.Client(client_id="edge_inference", userdata={"conn": conn})
    client.on_connect = on_connect
    client.on_message = on_message

    client.connect(BROKER_HOST, BROKER_PORT, keepalive=60)
    print("[edge_inference] Running (Supports AUTO & MANUAL modes). Ctrl+C to stop.")
    try:
        client.loop_forever()
    except KeyboardInterrupt:
        print("\n[edge_inference] Stopped.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
