"""
sensor_simulator.py
--------------------
Replaces physical temperature / humidity / occupancy sensors.
Generates realistic synthetic building-sensor data and publishes it
to the local MQTT broker (Mosquitto) every few seconds.

Run this in its own terminal AFTER starting the Mosquitto broker:
    mosquitto            (or: mosquitto -v  for verbose logs)
    python sensor_simulator.py
"""

import json
import math
import random
import time
from datetime import datetime

import paho.mqtt.client as mqtt

BROKER_HOST = "localhost"
BROKER_PORT = 1883
TOPIC = "hvac/sensors/data"
PUBLISH_INTERVAL_SEC = 5


def simulate_temperature(hour: float) -> float:
    """Day/night sine-wave pattern (approx 24-30 C) + small random noise."""
    base = 27 + 3 * math.sin((hour - 9) / 24 * 2 * math.pi)
    return round(base + random.uniform(-0.6, 0.6), 2)


def simulate_humidity(hour: float) -> float:
    base = 55 + 8 * math.sin((hour - 15) / 24 * 2 * math.pi)
    return round(base + random.uniform(-2, 2), 2)


def simulate_occupancy(hour: float) -> int:
    """People present roughly 9 AM - 6 PM on a 'working building' schedule."""
    if 9 <= hour <= 18:
        return 1 if random.random() < 0.9 else 0
    return 1 if random.random() < 0.05 else 0


def main():
    client = mqtt.Client(client_id="sensor_simulator")
    client.connect(BROKER_HOST, BROKER_PORT, keepalive=60)
    client.loop_start()

    print(f"[sensor_simulator] Publishing to '{TOPIC}' every {PUBLISH_INTERVAL_SEC}s. Ctrl+C to stop.")
    try:
        while True:
            now = datetime.now()
            hour = now.hour + now.minute / 60.0

            payload = {
                "timestamp": now.isoformat(timespec="seconds"),
                "hour_of_day": round(hour, 2),
                "temperature": simulate_temperature(hour),
                "humidity": simulate_humidity(hour),
                "occupancy": simulate_occupancy(hour),
            }

            client.publish(TOPIC, json.dumps(payload))
            print("[sensor_simulator] ->", payload)
            time.sleep(PUBLISH_INTERVAL_SEC)

    except KeyboardInterrupt:
        print("\n[sensor_simulator] Stopped.")
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
