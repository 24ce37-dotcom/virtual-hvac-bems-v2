"""tools/mqtt_watch.py - print every MQTT message on hvac/# (replacement for mosquitto_sub).

Run:  python tools/mqtt_watch.py            (all hvac topics)
      python tools/mqtt_watch.py --topic hvac/control/state
Works with paho-mqtt 1.x and 2.x.
"""
import argparse
import sys
import time

import paho.mqtt.client as mqtt


def make_client(client_id: str) -> mqtt.Client:
    """Create a client on paho-mqtt 1.x and 2.x (2.x needs a callback API version)."""
    try:
        return mqtt.Client(mqtt.CallbackAPIVersion.VERSION1, client_id=client_id)  # paho >= 2.0
    except AttributeError:
        return mqtt.Client(client_id=client_id)  # paho 1.x


def main() -> int:
    parser = argparse.ArgumentParser(description="Print MQTT messages")
    parser.add_argument("--host", default="localhost")
    parser.add_argument("--port", type=int, default=1883)
    parser.add_argument("--topic", default="hvac/#")
    args = parser.parse_args()

    def on_connect(client, userdata, flags, rc):
        print(f"[mqtt_watch] connected rc={rc}, subscribing to '{args.topic}'")
        client.subscribe(args.topic)

    def on_message(client, userdata, msg):
        text = msg.payload.decode("utf-8", errors="replace")
        print(f"[mqtt_watch] {time.strftime('%H:%M:%S')} {msg.topic} {text[:300]}")

    client = make_client("mqtt_watch")
    client.on_connect = on_connect
    client.on_message = on_message
    try:
        client.connect(args.host, args.port, keepalive=60)
    except OSError as exc:
        print(f"[mqtt_watch] cannot reach broker {args.host}:{args.port} -> {exc}")
        return 1
    try:
        client.loop_forever()
    except KeyboardInterrupt:
        print("\n[mqtt_watch] stopped")
    return 0


if __name__ == "__main__":
    sys.exit(main())
    