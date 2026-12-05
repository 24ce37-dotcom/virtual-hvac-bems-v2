# Virtual HVAC & Building Energy Management System — Edge AI Digital Twin

This is a **100% software-simulated, zero-hardware-cost** implementation of the **Virtual HVAC & Building Energy Management System Using Edge AI Simulation**, featuring a **Next.js 14 High-End Graphical Digital Twin Front-End** (`http://localhost:3000`) with **60-FPS animated HVAC schematics**, **Automatic (Edge AI) Mode**, **Manual Override Mode**, an **Interactive 6-Step Guided Walkthrough**, and an **HD Demo Video**.

---

## Project Architecture & Files

| File / Folder | Block Diagram Role |
|---|---|
| `Virtual HVAC Edge AI Simulator.lnk` (Desktop) | **One-Click Windows Desktop Icon** — launches Broker, Sensors, Edge AI, and Next.js UI |
| `code/start_all.bat` | One-click Windows launcher script |
| `code/sensor_simulator.py` | Simulated Temperature / Humidity / PIR Occupancy sensors (`hvac/sensors/data`) |
| `code/train_model.py` | Trains the Scikit-Learn `RandomForestRegressor` Edge AI model (`edge_ai_model.pkl`, MAE: `0.0350`) |
| `code/edge_inference.py` | Edge AI Inference + Automatic & Manual Control Logic + Virtual Actuators + SQLite Logging |
| `code/mosquitto_ws_only.conf` | Mosquitto WebSocket bridge (`ws://localhost:9001` <-> `localhost:1883`) |
| `code/hvac_log.db` | Local SQLite time-series database storing all telemetry & power records |
| `hvac-nextjs-ui/` | **Next.js 14 React High-End Graphical Digital Twin UI** (`http://localhost:3000`) |
| `hvac-nextjs-ui/app/page.js` | 60-FPS Animated AHU Canvas + Auto/Manual Control Deck + 6-Step Guided Walkthrough + Video Modal |
| `hvac-nextjs-ui/app/api/hvac/route.js` | Next.js Backend API bridging `hvac_log.db` (SQLite) and MQTT (`hvac/command/override`) |
| `Virtual_HVAC_Edge_AI_Project_Demo_Video.mp4` | **HD MP4 Demo Video** explaining what is done in the project & how to run Auto/Manual modes |
| `Virtual_HVAC_Complete_Project_Report.docx` | Complete Word Project Report (Abstract, Existing/Proposed, Reqs, AI Diagrams, ML Math, Code, Results, Bibliography) |
| `Virtual_HVAC_External_Demo_Presentation.pptx` | 15-Slide Widescreen PowerPoint Presentation for External Viva & Demo |

---

## 1. How to Launch the Project (One Click)

Simply double-click the **Virtual HVAC Edge AI Simulator** shortcut icon on your **Windows Desktop** (or double-click `code/start_all.bat`).

It will automatically:
1. Verify `edge_ai_model.pkl` (or train it via `train_model.py` if missing)
2. Start the Mosquitto MQTT Broker (`localhost:1883` + WebSocket `ws://localhost:9001`)
3. Start `sensor_simulator.py` (publishing synthetic building telemetry every 5 seconds)
4. Start `edge_inference.py` (running local Random Forest inference, actuator control, and SQLite logging)
5. Start the **Next.js High-End Graphical Digital Twin UI** and open **`http://localhost:3000`** in your browser.

---

## 2. Step-by-Step Guide: What to Do in Automatic & Manual Modes Till the End

Once **`http://localhost:3000`** opens, follow the **Interactive Demo Guide Banner** at the top of the Next.js screen (or click **`⚡ Auto-Perform Step ➔`** on each step):

1. **Step 1 — Observe Automatic (Edge AI) Baseline**:
   - The system starts in **`🤖 AUTOMATIC (EDGE AI)`** mode. Watch how the Random Forest model reads live MQTT sensor data every 5 seconds and automatically modulates the Compressor, Damper, and Fan.
   - *Next Action*: Click **`🎛️ MANUAL OVERRIDE`** at the top right.
2. **Step 2 — Toggle the 1500 W DX Chiller Compressor in Manual Mode**:
   - In **`🎛️ MANUAL OVERRIDE`** mode, click **`❄️ DX CHILLER COMPRESSOR (1500 W)`** to toggle the Chiller `ON` or `OFF`.
   - Watch the DX Cooling Coil in the 60-FPS AHU canvas glow icy cyan, the compressor rotor spin, and HVAC Power jump by `+1500 W`.
3. **Step 3 — Modulate the Fresh-Air Damper Louvers (`0% – 100%`)**:
   - Drag the **Modulating Air Damper Opening** slider (e.g., to `85%`) and observe the 3 damper louver blades inside the AHU schematic physically rotate open.
4. **Step 4 — Adjust VFD Supply Fan Speed & Test Manual Presets**:
   - Drag the **VFD Supply Fan Motor Speed** slider (`0% – 100%`) or click **`🚀 Max Turbo Cooling (100%)`** to accelerate the 6-blade green fan turbine up to `1800 RPM` and speed up the 95+ airflow particles.
5. **Step 5 — Inject Extreme Building Environment Scenarios**:
   - In the **Environment Simulator** box, click **`☀️ Peak Summer (31.4°C, Occ)`** and **`🌙 Cool Night (23.2°C, Empty)`** to test thermal load response.
6. **Step 6 — Return to Automatic (Edge AI) Mode & Verify Energy Savings**:
   - Click **`🤖 AUTOMATIC (EDGE AI)`** and **`🔄 Step 6: Resume Auto AI Stream`** to return closed-loop control to the Edge AI model and verify **~85–91% cumulative Wh energy savings** in the KPI ribbon and bottom charts.
