"""
dashboard.py
-------------
High-end local Streamlit + Plotly + Animated SVG Digital Twin Dashboard.
Supports both AUTOMATIC (Edge AI) mode and MANUAL Override mode, publishing
control overrides over MQTT (hvac/command/override) and reading historical
telemetry from SQLite (hvac_log.db).

Run with:
    python -m streamlit run dashboard.py
"""

import json
import sqlite3
import time

import pandas as pd
import paho.mqtt.publish as publish
import plotly.graph_objects as go
import streamlit as st
import streamlit.components.v1 as components

DB_PATH = "hvac_log.db"
BROKER_HOST = "localhost"
BROKER_PORT = 1883
OVERRIDE_TOPIC = "hvac/command/override"
REFRESH_SEC = 4

st.set_page_config(page_title="Virtual HVAC & Edge AI Digital Twin", layout="wide")

st.markdown("""
<style>
    .stApp { background-color: #07101A; color: #EAF2F8; }
    div[data-testid="stMetric"] {
        background: #101E2E;
        border: 1px solid #1E364D;
        border-left: 4px solid #00D4FF;
        padding: 12px 16px;
        border-radius: 10px;
    }
</style>
""", unsafe_allow_html=True)

st.title("🏢 Virtual HVAC & Building Energy Management — Edge AI Digital Twin")
st.caption("High-End Interactive Graphical Front-End · Automatic (Edge AI) & Manual Override Modes · Live Telemetry")


def send_mqtt_override(payload: dict):
    try:
        publish.single(
            OVERRIDE_TOPIC,
            payload=json.dumps(payload),
            hostname=BROKER_HOST,
            port=BROKER_PORT,
        )
    except Exception:
        pass


# ---------------- SIDEBAR: AUTO / MANUAL CONTROL DECK ----------------
with st.sidebar:
    st.header("🎛️ System Control Deck")
    mode_choice = st.radio(
        "Operation Mode",
        ["🤖 AUTOMATIC (Edge AI)", "🎛️ MANUAL OVERRIDE"],
        index=0,
        help="Switch between autonomous Random Forest Edge AI control and direct manual actuator control."
    )
    is_manual = "MANUAL" in mode_choice

    st.subheader("⚡ Actuator Controls")
    m_comp = st.toggle("Chiller Compressor (1500 W)", value=True, disabled=not is_manual)
    m_damper = st.slider("Modulating Damper (%)", 0, 100, 55, disabled=not is_manual)
    m_fan = st.slider("VFD Supply Fan Speed (%)", 0, 100, 65, disabled=not is_manual)

    st.divider()
    st.subheader("🌡️ Environment Simulator")
    env_override = st.checkbox("Override Simulated Sensors", value=False)
    c_temp = st.slider("Simulated Zone Temp (°C)", 18.0, 35.0, 26.5, 0.1, disabled=not env_override)
    c_hum = st.slider("Simulated Humidity (% RH)", 25.0, 90.0, 56.0, 1.0, disabled=not env_override)
    c_occ = st.selectbox("Zone Occupancy", [1, 0], format_func=lambda x: "OCCUPIED (1)" if x else "EMPTY (0)", disabled=not env_override)

    if st.button("🚀 Apply Control & Sensor State", use_container_width=True):
        send_mqtt_override({
            "mode": "MANUAL" if is_manual else "AUTO",
            "compressor_on": m_comp,
            "damper_pct": m_damper,
            "fan_speed_pct": m_fan,
            "env_override": env_override,
            "temperature": c_temp,
            "humidity": c_hum,
            "occupancy": c_occ,
        })
        st.success(f"Dispatched {'MANUAL' if is_manual else 'AUTO'} state to Edge AI Engine!")


def load_data(limit=200) -> pd.DataFrame:
    try:
        conn = sqlite3.connect(DB_PATH)
        df = pd.read_sql_query(
            f"SELECT * FROM hvac_log ORDER BY id DESC LIMIT {limit}", conn
        )
        conn.close()
        return df.iloc[::-1].reset_index(drop=True)
    except Exception:
        return pd.DataFrame()


def render_animated_svg(latest, mode_str):
    comp_on = bool(latest["compressor_on"])
    damper = float(latest["damper_pct"])
    fan = float(latest["fan_speed_pct"])
    temp = float(latest["temperature"])
    hum = float(latest["humidity"])
    occ = int(latest["occupancy"])
    power = float(latest["energy_w"])
    spin_dur = max(0.35, 3.0 - (fan / 100.0) * 2.5) if fan > 2 else 0
    spin_css = f"animation: spin {spin_dur:.2f}s linear infinite;" if spin_dur > 0 else ""
    flow_color = "#00D4FF" if comp_on else "#F59E0B"
    coil_color = "#00D4FF" if comp_on else "#334155"
    louver_deg = int((1.0 - damper / 100.0) * 75)

    return f"""
    <div style="background:#0B1623;border:1px solid #1E364D;border-radius:12px;padding:14px;font-family:sans-serif;color:#EAF2F8;">
      <style>
        @keyframes spin {{ 100% {{ transform: rotate(360deg); }} }}
        @keyframes dash {{ to {{ stroke-dashoffset: -40; }} }}
        .fan-rotor {{ transform-origin: 430px 105px; {spin_css} }}
        .air-stream {{ stroke-dasharray: 10 10; animation: dash 0.8s linear infinite; }}
      </style>
      <div style="display:flex;justify-content:space-between;margin-bottom:8px;font-size:12px;font-weight:bold;">
        <span style="color:#7DD3FC;">🏭 ANIMATED HVAC DIGITAL TWIN SCHEMATIC ({mode_str})</span>
        <span style="color:{flow_color};">Compressor: {'ON (1500W)' if comp_on else 'OFF'} | Damper: {damper:.0f}% | Fan: {fan:.0f}% | Power: {power:.0f}W</span>
      </div>
      <svg viewBox="0 0 900 200" width="100%" height="190" style="background:#07101A;border-radius:8px;border:1px solid #162B40;">
        <!-- AHU Box -->
        <rect x="25" y="25" width="490" height="150" rx="10" fill="#0D1D2E" stroke="#2E8B9A" stroke-width="2"/>
        <text x="40" y="45" fill="#7F98AC" font-size="11" font-weight="bold">AIR HANDLING UNIT (AHU)</text>

        <!-- Animated Airflow Stream -->
        <line x1="40" y1="105" x2="620" y2="105" stroke="{flow_color}" stroke-width="6" class="air-stream" opacity="0.75"/>

        <!-- Damper Louvers -->
        <rect x="85" y="55" width="48" height="100" rx="5" fill="#08121C" stroke="#1E364D"/>
        <g transform="translate(109, 80) rotate({louver_deg})"><rect x="-16" y="-3" width="32" height="6" fill="#38BDF8"/></g>
        <g transform="translate(109, 105) rotate({louver_deg})"><rect x="-16" y="-3" width="32" height="6" fill="#38BDF8"/></g>
        <g transform="translate(109, 130) rotate({louver_deg})"><rect x="-16" y="-3" width="32" height="6" fill="#38BDF8"/></g>
        <text x="109" y="170" fill="#00D4FF" font-size="11" text-anchor="middle" font-weight="bold">Damper {damper:.0f}%</text>

        <!-- Cooling Coil -->
        <rect x="215" y="55" width="90" height="100" rx="6" fill="#08121C" stroke="{coil_color}" stroke-width="2"/>
        <line x1="228" y1="75" x2="292" y2="75" stroke="{coil_color}" stroke-width="4"/>
        <line x1="228" y1="95" x2="292" y2="95" stroke="{coil_color}" stroke-width="4"/>
        <line x1="228" y1="115" x2="292" y2="115" stroke="{coil_color}" stroke-width="4"/>
        <line x1="228" y1="135" x2="292" y2="135" stroke="{coil_color}" stroke-width="4"/>
        <text x="260" y="170" fill="{coil_color}" font-size="11" text-anchor="middle" font-weight="bold">Chiller {'ON' if comp_on else 'OFF'}</text>

        <!-- Spinning Supply Fan -->
        <circle cx="430" cy="105" r="40" fill="#08121C" stroke="#10B981" stroke-width="2"/>
        <g class="fan-rotor">
          <ellipse cx="430" cy="82" rx="8" ry="18" fill="#10B981"/>
          <ellipse cx="430" cy="128" rx="8" ry="18" fill="#10B981"/>
          <ellipse cx="407" cy="105" rx="18" ry="8" fill="#10B981"/>
          <ellipse cx="453" cy="105" rx="18" ry="8" fill="#10B981"/>
          <circle cx="430" cy="105" r="8" fill="#EAF2F8"/>
        </g>
        <text x="430" y="170" fill="#10B981" font-size="11" text-anchor="middle" font-weight="bold">VFD Fan {fan:.0f}%</text>

        <!-- Smart Building Zone -->
        <rect x="575" y="25" width="295" height="150" rx="12" fill="#102437" stroke="#38BDF8" stroke-width="2"/>
        <text x="595" y="48" fill="#EAF2F8" font-size="12" font-weight="bold">BUILDING ZONE DIGITAL TWIN</text>
        <text x="595" y="82" fill="#00D4FF" font-size="22" font-weight="bold">{temp:.1f} °C</text>
        <text x="715" y="82" fill="#38BDF8" font-size="18" font-weight="bold">{hum:.1f} % RH</text>
        <text x="595" y="118" fill="#F59E0B" font-size="13" font-weight="bold">AI Demand Score: {latest['cooling_demand']:.2f}</text>
        <text x="595" y="148" fill="{'#10B981' if occ else '#94A3B8'}" font-size="13" font-weight="bold">
          Occupancy: {'🟢 PRESENT (Occupied)' if occ else '⚪ EMPTY (Energy Setback)'}
        </text>
      </svg>
    </div>
    """


df = load_data()

if df.empty:
    st.info("Waiting for telemetry... make sure sensor_simulator.py and edge_inference.py are running.")
else:
    latest = df.iloc[-1]
    c1, c2, c3, c4, c5, c6 = st.columns(6)
    c1.metric("Zone Temp (°C)", f"{latest['temperature']:.1f}")
    c2.metric("Humidity (%)", f"{latest['humidity']:.1f}")
    c3.metric("Occupancy", "OCCUPIED" if latest["occupancy"] else "EMPTY")
    c4.metric("AI Demand (0-1)", f"{latest['cooling_demand']:.2f}")
    c5.metric("Compressor", "ON" if latest["compressor_on"] else "OFF")
    c6.metric("Power Draw (W)", f"{latest['energy_w']:.0f}")

    components.html(render_animated_svg(latest, "MANUAL MODE" if is_manual else "AUTO EDGE AI MODE"), height=245)

    col_left, col_right = st.columns(2)
    with col_left:
        fig1 = go.Figure()
        fig1.add_trace(go.Scatter(x=df["timestamp"], y=df["temperature"], name="Temperature (°C)", line=dict(color="#00D4FF", width=2.5)))
        fig1.add_trace(go.Scatter(x=df["timestamp"], y=df["humidity"], name="Humidity (%)", line=dict(color="#F59E0B", width=2)))
        fig1.update_layout(title="Live Sensor Telemetry Trends", height=310, template="plotly_dark", margin=dict(t=40, b=20))
        st.plotly_chart(fig1, use_container_width=True)

    with col_right:
        fig2 = go.Figure()
        fig2.add_trace(go.Scatter(x=df["timestamp"], y=df["cooling_demand"], name="AI Cooling Demand (0-1)", line=dict(color="#10B981", width=2.5)))
        fig2.add_trace(go.Scatter(x=df["timestamp"], y=df["fan_speed_pct"] / 100.0, name="Fan Speed Ratio (0-1)", line=dict(color="#38BDF8", dash="dot")))
        fig2.update_layout(title="Edge AI Decision Signal & Fan Modulation", height=310, template="plotly_dark", margin=dict(t=40, b=20))
        st.plotly_chart(fig2, use_container_width=True)

    fig3 = go.Figure()
    fig3.add_trace(go.Bar(x=df["timestamp"], y=df["energy_w"], name="HVAC Power (W)", marker_color="#F97316"))
    fig3.update_layout(title="Instantaneous HVAC Electrical Power Consumption (Watts)", height=270, template="plotly_dark", margin=dict(t=40, b=20))
    st.plotly_chart(fig3, use_container_width=True)

time.sleep(REFRESH_SEC)
st.rerun()
