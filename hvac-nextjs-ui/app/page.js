'use client';

import React, { useState, useEffect, useRef } from 'react';

function computeEdgeAIDemand(temp, hum, occ) {
  const raw = 0.12 * (temp - 24.0) + 0.01 * (hum - 50.0) + 0.25 * (occ ? 1 : 0);
  return Math.max(0.0, Math.min(1.0, raw));
}

const WALKTHROUGH_STEPS = [
  {
    step: 1,
    title: 'Step 1 of 6: Observe Automatic (Edge AI) Baseline',
    instruction:
      'The project starts in AUTOMATIC (EDGE AI) mode. The trained Random Forest model reads live MQTT sensor data (Temperature, Humidity, Occupancy) every 5s and automatically computes Cooling Demand (0–1) to control the Compressor, Damper, and Fan.',
    nextAction: 'Click "🎛️ MANUAL OVERRIDE" (or click "Perform Step ➔" below) to switch to Manual Mode.',
  },
  {
    step: 2,
    title: 'Step 2 of 6: Toggle the 1500W DX Chiller Compressor in Manual Mode',
    instruction:
      'You are now in MANUAL OVERRIDE mode! All manual actuator controls are unlocked. Click the "❄️ DX CHILLER COMPRESSOR (1500 W)" button to turn the Chiller ON or OFF.',
    nextAction: 'Watch the DX Chiller Coil in the AHU graphic glow icy cyan, the rotor spin, and HVAC Power jump by +1500 W.',
  },
  {
    step: 3,
    title: 'Step 3 of 6: Modulate the Fresh-Air Damper Louvers (0% – 100%)',
    instruction:
      'Drag the "Modulating Air Damper Opening" slider between 0% and 100% (for example, set it to 85%).',
    nextAction: 'Observe the 3 damper blades on the left of the AHU schematic physically rotate to open the airway.',
  },
  {
    step: 4,
    title: 'Step 4 of 6: Adjust VFD Supply Fan Speed & Test Manual Presets',
    instruction:
      'Drag the "VFD Supply Fan Motor Speed" slider (0% – 100%) or click one of the 4 Quick Presets like "🚀 Max Turbo Cooling (100%)" or "🍃 Eco Ventilation Only".',
    nextAction: 'Watch the 6-blade green fan impeller accelerate up to 1800 RPM and push faster airflow particles into the room.',
  },
  {
    step: 5,
    title: 'Step 5 of 6: Inject Building Environment Scenarios (Summer / Night / Humid)',
    instruction:
      'In the "Environment Simulator & Scenario Injector" box below, click "☀️ Peak Summer (31.4°C, Occ)" and then "🌙 Cool Night (23.2°C, Empty)".',
    nextAction: 'Notice how in Manual Mode, power stays fixed until you change it—now switch back to AUTO mode in Step 6 to see the AI adapt automatically!',
  },
  {
    step: 6,
    title: 'Step 6 of 6: Return to Automatic (Edge AI) Mode & Verify Energy Savings',
    instruction:
      'Click "🤖 AUTOMATIC (EDGE AI)" and "🔄 Resume Auto Sensor Stream" to complete the closed-loop cycle. All telemetry & actuator states are logged in SQLite (hvac_log.db).',
    nextAction: 'Check the "Energy Saved vs Fixed" KPI card (top right) and the Bottom Charts to present your final ~80–91% energy reduction results!',
  },
];

function SvgLineChart({ data, keys, colors, labels, minVal, maxVal, height = 210 }) {
  if (!data || data.length < 2) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7f98ac', fontSize: 12 }}>
        Collecting live telemetry points...
      </div>
    );
  }
  const W = 540;
  const H = height;
  const padL = 38, padR = 14, padT = 18, padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const mapX = (i) => padL + (i / Math.max(1, data.length - 1)) * plotW;
  const mapY = (v) => {
    const clamped = Math.max(minVal, Math.min(maxVal, Number(v) || 0));
    return padT + plotH - ((clamped - minVal) / Math.max(0.001, maxVal - minVal)) * plotH;
  };

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * (maxVal - minVal));

  return (
    <div style={{ width: '100%' }}>
      <div style={{ display: 'flex', gap: 14, marginBottom: 6, fontSize: 11 }}>
        {labels.map((lbl, idx) => (
          <span key={lbl} style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#d5e4f0' }}>
            <span style={{ width: 10, height: 3, background: colors[idx], display: 'inline-block', borderRadius: 2 }} />
            {lbl}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height, background: '#07111d', borderRadius: 8, border: '1px solid #162b40' }}>
        {gridTicks.map((gv, idx) => {
          const y = mapY(gv);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#13263a" strokeDasharray="3 3" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} fill="#6e889e" fontSize="9.5" textAnchor="end" fontFamily="JetBrains Mono">
                {gv >= 100 ? Math.round(gv) : gv.toFixed(1)}
              </text>
            </g>
          );
        })}

        {keys.map((k, kIdx) => {
          const pts = data.map((row, i) => `${mapX(i).toFixed(1)},${mapY(row[k]).toFixed(1)}`).join(' ');
          return (
            <g key={k}>
              <polyline fill="none" stroke={colors[kIdx]} strokeWidth="2.3" points={pts} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function HvacDigitalTwinPage() {
  const [mode, setMode] = useState('AUTO'); // 'AUTO' | 'MANUAL'
  const [customEnv, setCustomEnv] = useState(false);
  const [guideStep, setGuideStep] = useState(0); // 0..5 index into WALKTHROUGH_STEPS
  const [showDemoModal, setShowDemoModal] = useState(false);

  const [temperature, setTemperature] = useState(26.4);
  const [humidity, setHumidity] = useState(56.0);
  const [occupancy, setOccupancy] = useState(1);
  const [coolingDemand, setCoolingDemand] = useState(0.54);

  const [compressorOn, setCompressorOn] = useState(true);
  const [damperPct, setDamperPct] = useState(54.0);
  const [fanSpeedPct, setFanSpeedPct] = useState(65.0);
  const [powerW, setPowerW] = useState(1597.5);

  const [cumFixedWh, setCumFixedWh] = useState(45.0);
  const [cumActualWh, setCumActualWh] = useState(11.8);
  const [history, setHistory] = useState([]);
  const [logs, setLogs] = useState([]);
  const [clock, setClock] = useState('--:--:--');
  useState(false);

  const canvasRef = useRef(null);
  const stateRef = useRef({
    mode: 'AUTO',
    temperature: 26.4,
    humidity: 56.0,
    occupancy: 1,
    coolingDemand: 0.54,
    compressorOn: true,
    damperPct: 54.0,
    fanSpeedPct: 65.0,
    powerW: 1597.5,
  });

  useEffect(() => {
    stateRef.current = {
      mode,
      temperature,
      humidity,
      occupancy,
      coolingDemand,
      compressorOn,
      damperPct,
      fanSpeedPct,
      powerW,
    };
  }, [mode, temperature, humidity, occupancy, coolingDemand, compressorOn, damperPct, fanSpeedPct, powerW]);

  const addLog = (msg, tag = mode) => {
    const ts = new Date().toLocaleTimeString();
    setLogs((prev) => [{ ts, tag, msg }, ...prev.slice(0, 34)]);
  };

  const dispatchBackendCommand = async (payload) => {
    try {
      await fetch('/api/hvac', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      // ignore offline
    }
  };

  const applyComputedState = (nextMode, t, h, occ, mComp, mDamper, mFan) => {
    const demand = computeEdgeAIDemand(t, h, occ);
    let comp = mComp;
    let dmp = mDamper;
    let fan = mFan;

    if (nextMode === 'AUTO') {
      comp = demand > 0.45;
      dmp = +(demand * 100).toFixed(1);
      fan = +Math.min(100, demand * 120).toFixed(1);
    }

    const pwr = +((comp ? 1500 : 0) + (fan / 100) * 150).toFixed(1);

    setCoolingDemand(+demand.toFixed(3));
    setCompressorOn(comp);
    setDamperPct(dmp);
    setFanSpeedPct(fan);
    setPowerW(pwr);

    return { demand, comp, dmp, fan, pwr };
  };
    // Runs once on page load (the polling effect re-runs on every mode change, so it must not log this)
  useEffect(() => {
    addLog('Virtual HVAC Edge AI Digital Twin initialized (Automatic & Manual Override ready)', 'AUTO');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Poll SQLite / Backend API + update clock every 3 seconds
  useEffect(() => {
    

    const pollBackend = async () => {
      setClock(new Date().toLocaleTimeString());
      try {
        const res = await fetch('/api/hvac', { cache: 'no-store' });
        const json = await res.json();
        if (json.ok && json.rows && json.rows.length > 0) {
          const rows = json.rows;
          setHistory(rows.slice(-36));

          const latest = rows[rows.length - 1];
                    // LIVE only if the newest DB row is fresh (stays false when the backend is stopped)
          const ageMs = Date.now() - new Date(latest.timestamp).getTime();
          setBackendLive(Number.isFinite(ageMs) && ageMs < 20000);
          if (!customEnv) {
            setTemperature(+Number(latest.temperature).toFixed(2));
            setHumidity(+Number(latest.humidity).toFixed(1));
            setOccupancy(Number(latest.occupancy));
          }
          if (mode === 'AUTO' && !customEnv) {
            setCoolingDemand(+Number(latest.cooling_demand).toFixed(3));
            setCompressorOn(Boolean(latest.compressor_on));
            setDamperPct(+Number(latest.damper_pct).toFixed(1));
            setFanSpeedPct(+Number(latest.fan_speed_pct).toFixed(1));
            setPowerW(+Number(latest.energy_w).toFixed(1));
          }

          const dtH = 5.0 / 3600.0;
          const fixedWh = rows.length * 1650.0 * dtH;
          const actualWh = rows.reduce((acc, r) => acc + Number(r.energy_w || 0) * dtH, 0);
          setCumFixedWh(fixedWh);
          setCumActualWh(actualWh);
        }
                 else {
          setBackendLive(false);
        }
      } catch (e) {
        setBackendLive(false);
      }
    };

    pollBackend();
    const timer = setInterval(pollBackend, 3000);
    return () => clearInterval(timer);
  }, [mode, customEnv]);

  // 60-FPS Animated HVAC Digital Twin Canvas
  useEffect(() => {
    let animId;
    let fanAngle = 0;
    let compAngle = 0;

    const particles = Array.from({ length: 95 }, () => ({
      progress: Math.random(),
      lane: (Math.random() - 0.5) * 34,
      size: 2 + Math.random() * 2.4,
    }));

    const renderCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const W = rect.width;
      const H = rect.height;
      const st = stateRef.current;

      ctx.clearRect(0, 0, W, H);

      // Blueprint Grid
      ctx.strokeStyle = 'rgba(28, 56, 84, 0.28)';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 30) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = 0; y < H; y += 30) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }

      const drawBox = (x, y, w, h, r, fill, stroke, lw = 2) => {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
      };

      const ahuX = 32, ahuY = 56, ahuW = W * 0.51, ahuH = 200;
      const zoneX = ahuX + ahuW + 44, zoneY = 46, zoneW = W - zoneX - 24, zoneH = 290;

      // Supply Ductwork
      drawBox(ahuX + ahuW - 6, ahuY + 55, 56, 66, 4, '#0c1f32', '#264a68', 2);

      // Return Air Duct
      ctx.beginPath();
      ctx.moveTo(zoneX + 34, zoneY + zoneH);
      ctx.lineTo(zoneX + 34, H - 48);
      ctx.lineTo(ahuX + 68, H - 48);
      ctx.lineTo(ahuX + 68, ahuY + ahuH);
      ctx.strokeStyle = '#38232c';
      ctx.lineWidth = 20;
      ctx.stroke();
      ctx.strokeStyle = '#6e3b42';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10px Inter';
      ctx.fillText('RETURN AIR EXHAUST DUCT', ahuX + 140, H - 44);

      // AHU Chassis
      drawBox(ahuX, ahuY, ahuW, ahuH, 12, 'rgba(12, 26, 42, 0.94)', '#2e8b9a', 2.2);
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 11px Inter';
      ctx.fillText('AIR HANDLING UNIT (AHU) — 60-FPS REAL-TIME DIGITAL TWIN', ahuX + 12, ahuY - 10);

      // 1. Modulating Damper Louvers
      const dmpX = ahuX + 24, dmpY = ahuY + 26, dmpW = 54, dmpH = 144;
      drawBox(dmpX, dmpY, dmpW, dmpH, 6, '#07121e', '#1f3b54', 1.5);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10px Inter';
      ctx.textAlign = 'center';
      ctx.fillText('DAMPER', dmpX + dmpW / 2, dmpY - 6);
      ctx.fillStyle = '#00d4ff';
      ctx.font = '700 11px JetBrains Mono';
      ctx.fillText(`${st.damperPct.toFixed(0)}%`, dmpX + dmpW / 2, dmpY + dmpH + 15);

      const openRad = (1 - st.damperPct / 100) * (Math.PI / 2.2);
      for (let i = 0; i < 3; i++) {
        const cy = dmpY + 28 + i * 44;
        const cx = dmpX + dmpW / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(openRad);
        drawBox(-20, -4, 40, 8, 3, '#38bdf8', '#e0f2fe', 1);
        ctx.beginPath();
        ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();
        ctx.restore();
      }

      // 2. DX Cooling Coil & Compressor Rotor
      const coilX = dmpX + dmpW + 28, coilY = ahuY + 26, coilW = 86, coilH = 144;
      drawBox(
        coilX, coilY, coilW, coilH, 8,
        st.compressorOn ? 'rgba(0, 212, 255, 0.17)' : '#07121e',
        st.compressorOn ? '#00d4ff' : '#263b4d',
        2
      );
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10px Inter';
      ctx.fillText('DX CHILLER COIL', coilX + coilW / 2, coilY - 6);

      ctx.strokeStyle = st.compressorOn ? '#00d4ff' : '#334155';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let r = 0; r < 5; r++) {
        const ry = coilY + 22 + r * 24;
        ctx.moveTo(coilX + 14, ry);
        ctx.lineTo(coilX + coilW - 14, ry);
      }
      ctx.stroke();

      const compCX = coilX + coilW / 2, compCY = coilY + coilH - 28;
      if (st.compressorOn) compAngle += 0.13;
      ctx.save();
      ctx.translate(compCX, compCY);
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fillStyle = st.compressorOn ? '#062c3e' : '#111c26';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = st.compressorOn ? '#f59e0b' : '#334155';
      ctx.stroke();
      ctx.rotate(compAngle);
      for (let k = 0; k < 4; k++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(13, 0);
        ctx.strokeStyle = st.compressorOn ? '#fbbf24' : '#475569';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = st.compressorOn ? '#f59e0b' : '#64748b';
      ctx.font = '700 10px JetBrains Mono';
      ctx.fillText(st.compressorOn ? 'COMP: ON (1500W)' : 'COMP: OFF (0W)', compCX, coilY + coilH + 15);

      // 3. VFD Supply Fan Impeller
      const fanCX = coilX + coilW + 72, fanCY = ahuY + ahuH / 2 - 4;
      const fanR = 44;
      fanAngle += (st.fanSpeedPct / 100) * 0.23;

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10px Inter';
      ctx.fillText('VFD SUPPLY FAN', fanCX, ahuY + 20);

      ctx.beginPath();
      ctx.arc(fanCX, fanCY, fanR + 6, 0, Math.PI * 2);
      ctx.fillStyle = '#07121e';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = st.fanSpeedPct > 5 ? '#10b981' : '#263b4d';
      ctx.stroke();

      ctx.save();
      ctx.translate(fanCX, fanCY);
      ctx.rotate(fanAngle);
      for (let b = 0; b < 6; b++) {
        ctx.rotate((Math.PI * 2) / 6);
        ctx.beginPath();
        ctx.ellipse(fanR * 0.48, 0, fanR * 0.42, 8.5, 0.25, 0, Math.PI * 2);
        ctx.fillStyle = st.fanSpeedPct > 5 ? '#10b981' : '#334155';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#10b981';
      ctx.font = '700 11px JetBrains Mono';
      ctx.fillText(`FAN: ${st.fanSpeedPct.toFixed(0)}%`, fanCX, ahuY + ahuH - 8);

      // Airflow Particles
      const pSpeed = Math.max(0.0015, (st.fanSpeedPct / 100) * 0.015);
      const pColor = st.compressorOn ? '#00d4ff' : '#f59e0b';
      for (const p of particles) {
        p.progress += pSpeed;
        if (p.progress > 1) p.progress -= 1;
        const px = ahuX + 12 + p.progress * (zoneX - ahuX + 36);
        const py = ahuY + 86 + p.lane;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fillStyle = pColor;
        ctx.shadowColor = pColor;
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // Building Zone Digital Twin Room
      const tNorm = Math.max(0, Math.min(1, (st.temperature - 21) / 11));
      const rCol = Math.round(14 + tNorm * 165);
      const gCol = Math.round(62 - tNorm * 26);
      const bCol = Math.round(98 - tNorm * 68);
      drawBox(zoneX, zoneY, zoneW, zoneH, 14, `rgba(${rCol}, ${gCol}, ${bCol}, 0.34)`, '#38bdf8', 2.2);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#eaf2f8';
      ctx.font = '700 11px Inter';
      ctx.fillText('SMART BUILDING ZONE DIGITAL TWIN', zoneX + 12, zoneY - 10);

      // Ceiling Diffusers
      for (let d = 0; d < 2; d++) {
        const dx = zoneX + 52 + d * (zoneW * 0.44);
        const dy = zoneY + 12;
        drawBox(dx - 20, dy, 40, 9, 3, '#1e3a5f', '#7dd3fc', 1);
        if (st.fanSpeedPct > 5) {
          const grad = ctx.createLinearGradient(dx, dy + 9, dx, dy + 112);
          grad.addColorStop(0, st.compressorOn ? 'rgba(0, 212, 255, 0.32)' : 'rgba(245, 158, 11, 0.22)');
          grad.addColorStop(1, 'rgba(0, 212, 255, 0.0)');
          ctx.beginPath();
          ctx.moveTo(dx - 16, dy + 9);
          ctx.lineTo(dx + 16, dy + 9);
          ctx.lineTo(dx + 48, dy + 112);
          ctx.lineTo(dx - 48, dy + 112);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }
      }

      // Room HUD Overlay
      drawBox(zoneX + 14, zoneY + 40, zoneW - 28, 72, 8, 'rgba(6, 14, 24, 0.84)', '#1e3a56', 1.2);
      ctx.fillStyle = '#00d4ff';
      ctx.font = '700 17px JetBrains Mono';
      ctx.fillText(`${st.temperature.toFixed(1)}°C`, zoneX + 24, zoneY + 68);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '600 12.5px JetBrains Mono';
      ctx.fillText(`${st.humidity.toFixed(0)}% RH`, zoneX + 24, zoneY + 94);

      ctx.textAlign = 'right';
      ctx.fillStyle = st.mode === 'AUTO' ? '#10b981' : '#f59e0b';
      ctx.font = '700 11px JetBrains Mono';
      ctx.fillText(`MODE: ${st.mode}`, zoneX + zoneW - 24, zoneY + 66);
      ctx.fillStyle = '#eaf2f8';
      ctx.fillText(`AI DEMAND: ${st.coolingDemand.toFixed(2)}`, zoneX + zoneW - 24, zoneY + 92);

      // Occupants inside Room
      const floorY = zoneY + zoneH - 34;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(zoneX + 14, floorY);
      ctx.lineTo(zoneX + zoneW - 14, floorY);
      ctx.stroke();

      ctx.textAlign = 'center';
      if (st.occupancy) {
        for (let p = 0; p < 3; p++) {
          const px = zoneX + 50 + p * ((zoneW - 100) / 2);
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(px, floorY - 46, 10, 0, Math.PI * 2);
          ctx.fill();
          drawBox(px - 13, floorY - 33, 26, 30, 6, '#059669', '#34d399', 1.5);
        }
        ctx.fillStyle = '#34d399';
        ctx.font = '700 10.5px Inter';
        ctx.fillText('🟢 PIR SENSOR: OCCUPANTS PRESENT', zoneX + zoneW / 2, floorY + 20);
      } else {
        ctx.fillStyle = '#64748b';
        ctx.font = '600 10.5px Inter';
        ctx.fillText('⚪ ZONE EMPTY — AI ENERGY SAVING SETBACK', zoneX + zoneW / 2, floorY - 20);
      }

      ctx.textAlign = 'left';
      animId = requestAnimationFrame(renderCanvas);
    };

    animId = requestAnimationFrame(renderCanvas);
    return () => cancelAnimationFrame(animId);
  }, []);

  // Mode Switching Handler
  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'MANUAL' && guideStep === 0) {
      setGuideStep(1);
    }
    const res = applyComputedState(nextMode, temperature, humidity, occupancy, compressorOn, damperPct, fanSpeedPct);
    dispatchBackendCommand({
      mode: nextMode,
      compressor_on: res.comp,
      damper_pct: res.dmp,
      fan_speed_pct: res.fan,
      env_override: customEnv,
      temperature,
      humidity,
      occupancy,
    });
    addLog(`Switched operation mode to ${nextMode}`, nextMode);
  };

  // Manual Actuator Handlers
  const handleManualCompToggle = () => {
    if (mode !== 'MANUAL') return;
    const nextComp = !compressorOn;
    if (guideStep === 1) setGuideStep(2);
    const res = applyComputedState('MANUAL', temperature, humidity, occupancy, nextComp, damperPct, fanSpeedPct);
    dispatchBackendCommand({
      mode: 'MANUAL',
      compressor_on: res.comp,
      damper_pct: res.dmp,
      fan_speed_pct: res.fan,
      env_override: customEnv,
      temperature,
      humidity,
      occupancy,
    });
    addLog(`Manual Chiller Compressor toggled ${nextComp ? 'ON (1500W)' : 'OFF (0W)'}`, 'MANUAL');
  };

  const handleManualSlider = (nextDamper, nextFan) => {
    if (mode !== 'MANUAL') return;
    if (nextDamper !== damperPct && guideStep === 2) setGuideStep(3);
    if (nextFan !== fanSpeedPct && guideStep === 3) setGuideStep(4);
    const res = applyComputedState('MANUAL', temperature, humidity, occupancy, compressorOn, nextDamper, nextFan);
    dispatchBackendCommand({
      mode: 'MANUAL',
      compressor_on: res.comp,
      damper_pct: res.dmp,
      fan_speed_pct: res.fan,
      env_override: customEnv,
      temperature,
      humidity,
      occupancy,
    });
  };

  const handleManualPreset = (comp, dmp, fan, label) => {
    setMode('MANUAL');
    if (guideStep < 4) setGuideStep(4);
    const res = applyComputedState('MANUAL', temperature, humidity, occupancy, comp, dmp, fan);
    dispatchBackendCommand({
      mode: 'MANUAL',
      compressor_on: res.comp,
      damper_pct: res.dmp,
      fan_speed_pct: res.fan,
      env_override: customEnv,
      temperature,
      humidity,
      occupancy,
    });
    addLog(`Applied Manual Preset: ${label} (Comp=${comp ? 'ON' : 'OFF'}, Damper=${dmp}%, Fan=${fan}%)`, 'MANUAL');
  };

  // Environment Scenario Handlers
  const handleEnvChange = (nextTemp, nextHum, nextOcc, label = '') => {
    setCustomEnv(true);
    setTemperature(nextTemp);
    setHumidity(nextHum);
    setOccupancy(nextOcc);
    if (guideStep === 4) setGuideStep(5);
    const res = applyComputedState(mode, nextTemp, nextHum, nextOcc, compressorOn, damperPct, fanSpeedPct);
    dispatchBackendCommand({
      mode,
      compressor_on: res.comp,
      damper_pct: res.dmp,
      fan_speed_pct: res.fan,
      env_override: true,
      temperature: nextTemp,
      humidity: nextHum,
      occupancy: nextOcc,
    });
    if (label) {
      addLog(`Injected Scenario: ${label} (T=${nextTemp}°C, H=${nextHum}%, Occ=${nextOcc})`, mode);
    }
  };

  const handleResumeAutoStream = () => {
    setCustomEnv(false);
    setMode('AUTO');
    setGuideStep(0);
    dispatchBackendCommand({ mode: 'AUTO', env_override: false });
    addLog('Resumed automatic diurnal sensor stream & Edge AI control', 'AUTO');
  };

  // Perform the current guided step automatically when user clicks "Perform This Step ➔"
  const executeGuidedStepAction = () => {
    if (guideStep === 0) {
      handleModeSwitch('MANUAL');
      setGuideStep(1);
    } else if (guideStep === 1) {
      handleManualCompToggle();
      setGuideStep(2);
    } else if (guideStep === 2) {
      handleManualSlider(85, fanSpeedPct);
      addLog('Guided Step 3: Set Modulating Damper to 85% Open', 'MANUAL');
      setGuideStep(3);
    } else if (guideStep === 3) {
      handleManualPreset(true, 95, 100, 'Max Turbo Cooling');
      setGuideStep(4);
    } else if (guideStep === 4) {
      handleEnvChange(31.4, 66, 1, 'Peak Summer Occupied');
      setGuideStep(5);
    } else {
      handleResumeAutoStream();
      setGuideStep(0);
    }
  };

  const savingsPct = Math.max(0, (1 - cumActualWh / Math.max(0.01, cumFixedWh)) * 100);
  const fanRpm = Math.round((fanSpeedPct / 100) * 1800);
  const bladeAngle = Math.round((damperPct / 100) * 90);
  const currentGuide = WALKTHROUGH_STEPS[guideStep];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* TOP HEADER */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14,
          padding: '14px 26px',
          background: 'rgba(7, 15, 26, 0.94)',
          borderBottom: '1px solid #1c354d',
          position: 'sticky',
          top: 0,
          zIndex: 100,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #0d2538, #163b54)',
              border: '1.5px solid #00d4ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 15px rgba(0, 212, 255, 0.28)',
              fontSize: 20,
            }}
          >
            ❄️
          </div>
          <div>
            <h1 style={{ fontSize: 16, fontWeight: 800, letterSpacing: 0.6, color: '#ffffff' }}>
              VIRTUAL HVAC &amp; BUILDING ENERGY MANAGEMENT SYSTEM
            </h1>
            <span style={{ fontSize: 11, color: '#7f98ac', letterSpacing: 1.2 }}>
              USING EDGE AI SIMULATION · AUTOMATIC (EDGE AI) &amp; MANUAL OVERRIDE DIGITAL TWIN
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button
            onClick={() => setShowDemoModal(true)}
            style={{
              background: 'linear-gradient(135deg, #2563eb, #00d4ff)',
              border: 'none',
              borderRadius: 999,
              padding: '7px 15px',
              fontSize: 12,
              fontWeight: 800,
              color: '#04101c',
              cursor: 'pointer',
              boxShadow: '0 0 14px rgba(0, 212, 255, 0.4)',
            }}
          >
            🎬 Watch Demo Video &amp; Project Guide
          </button>

          {/* Mode Switch Pill */}
          <div
            style={{
              display: 'flex',
              background: '#08111c',
              border: '1px solid #1c354d',
              borderRadius: 999,
              padding: 3,
              gap: 4,
            }}
          >
            <button
              onClick={() => handleModeSwitch('AUTO')}
              style={{
                border: 'none',
                borderRadius: 999,
                padding: '7px 16px',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: mode === 'AUTO' ? 'linear-gradient(135deg, #059669, #10b981)' : 'transparent',
                color: mode === 'AUTO' ? '#04130d' : '#7f98ac',
                boxShadow: mode === 'AUTO' ? '0 0 14px rgba(16,185,129,0.45)' : 'none',
              }}
            >
              🤖 AUTOMATIC (EDGE AI)
            </button>
            <button
              onClick={() => handleModeSwitch('MANUAL')}
              style={{
                border: 'none',
                borderRadius: 999,
                padding: '7px 16px',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: mode === 'MANUAL' ? 'linear-gradient(135deg, #d97706, #f59e0b)' : 'transparent',
                color: mode === 'MANUAL' ? '#180d02' : '#7f98ac',
                boxShadow: mode === 'MANUAL' ? '0 0 14px rgba(245,158,11,0.45)' : 'none',
              }}
            >
              🎛️ MANUAL OVERRIDE
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: 999,
              background: '#0b1726',
              border: '1px solid #1c354d',
              fontSize: 11.5,
              color: '#94a3b8',
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: backendLive ? '#10b981' : '#00d4ff',
                boxShadow: `0 0 10px ${backendLive ? '#10b981' : '#00d4ff'}`,
              }}
            />
            <span>{backendLive ? 'Live MQTT & Edge AI Connected' : 'No fresh data - standalone sim'}</span>
            <span>|</span>
            <span className="mono" style={{ color: '#eaf2f8' }}>{clock}</span>
          </div>
        </div>
      </header>

      {/* DEMO VIDEO & PROJECT WALKTHROUGH MODAL */}
      {showDemoModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(3, 8, 15, 0.85)',
            backdropFilter: 'blur(8px)',
            zIndex: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              background: '#0b1624',
              border: '2px solid #00d4ff',
              borderRadius: 16,
              maxWidth: 960,
              width: '100%',
              padding: 22,
              boxShadow: '0 20px 60px rgba(0,0,0,0.75)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 800, color: '#00d4ff' }}>
                  🎬 Project Demo Video &amp; End-to-End Execution Guide
                </h2>
                <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                  What is done in this project &amp; how to demonstrate Automatic (Edge AI) and Manual Override modes
                </p>
              </div>
              <button
                onClick={() => setShowDemoModal(false)}
                style={{
                  background: '#1e293b',
                  border: '1px solid #475569',
                  color: '#ffffff',
                  borderRadius: 8,
                  padding: '6px 14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ✕ Close
              </button>
            </div>

            <video
              src="/demo_video.mp4"
              controls
              autoPlay
              style={{
                width: '100%',
                maxHeight: 440,
                background: '#000',
                borderRadius: 10,
                border: '1px solid #1c354d',
                marginBottom: 14,
              }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 12, color: '#d8e8f4' }}>
              <div style={{ background: '#07111d', padding: 12, borderRadius: 8, border: '1px solid #162b40' }}>
                <strong style={{ color: '#10b981' }}>✔ What Is Done in This Project:</strong>
                <p style={{ marginTop: 4, color: '#94a3b8', lineHeight: 1.45 }}>
                  1. Software-simulated sensors stream Temp, Humidity &amp; Occupancy over Mosquitto MQTT.<br />
                  2. Scikit-Learn Random Forest Edge AI model predicts 0–1 Cooling Demand (MAE 0.035).<br />
                  3. Modulates Compressor (1500W), Damper (%) &amp; VFD Fan (150W), logging to SQLite.<br />
                  4. Interactive Digital Twin visualizes 60-FPS AHU graphics with Auto &amp; Manual modes.
                </p>
              </div>
              <div style={{ background: '#07111d', padding: 12, borderRadius: 8, border: '1px solid #162b40' }}>
                <strong style={{ color: '#f59e0b' }}>✔ How to Run Manual Mode Till the End:</strong>
                <p style={{ marginTop: 4, color: '#94a3b8', lineHeight: 1.45 }}>
                  1. Click <b>MANUAL OVERRIDE</b> to unlock manual controls.<br />
                  2. Toggle <b>Chiller Compressor</b> ON/OFF &amp; drag <b>Damper / Fan</b> sliders.<br />
                  3. Click <b>Peak Summer</b> or <b>Cool Night</b> scenarios to test load response.<br />
                  4. Switch back to <b>AUTOMATIC (EDGE AI)</b> to demonstrate ~85–91% energy savings.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTENT */}
      <main style={{ maxWidth: 1620, width: '100%', margin: '0 auto', padding: '16px 24px 40px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* INTERACTIVE STEP-BY-STEP GUIDED WALKTHROUGH BANNER ("WHAT TO DO NEXT") */}
        <section
          style={{
            background: 'linear-gradient(90deg, rgba(16, 36, 58, 0.95), rgba(11, 24, 39, 0.95))',
            border: '1.5px solid #00d4ff',
            borderRadius: 12,
            padding: '12px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
            boxShadow: '0 6px 22px rgba(0, 212, 255, 0.14)',
          }}
        >
          <div style={{ flex: 1, minWidth: 300 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <span
                style={{
                  background: '#00d4ff',
                  color: '#04101c',
                  fontWeight: 800,
                  fontSize: 10.5,
                  padding: '2px 8px',
                  borderRadius: 99,
                  textTransform: 'uppercase',
                }}
              >
                Interactive Demo Guide
              </span>
              <span style={{ fontSize: 13.5, fontWeight: 800, color: '#ffffff' }}>{currentGuide.title}</span>
            </div>
            <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.4 }}>{currentGuide.instruction}</div>
            <div style={{ fontSize: 11.5, color: '#fbbf24', fontWeight: 700, marginTop: 4 }}>
              👉 What to do next: {currentGuide.nextAction}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={() => setGuideStep((s) => (s > 0 ? s - 1 : WALKTHROUGH_STEPS.length - 1))}
              style={{
                background: '#0f2236',
                border: '1px solid #264a68',
                color: '#cbd5e1',
                padding: '8px 12px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ⬅ Prev
            </button>
            <button
              onClick={executeGuidedStepAction}
              style={{
                background: 'linear-gradient(135deg, #10b981, #059669)',
                border: 'none',
                color: '#04130d',
                padding: '8px 14px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 0 12px rgba(16,185,129,0.4)',
              }}
            >
              ⚡ Auto-Perform Step {guideStep + 1} ➔
            </button>
            <button
              onClick={() => setGuideStep((s) => (s + 1) % WALKTHROUGH_STEPS.length)}
              style={{
                background: '#0f2236',
                border: '1px solid #00d4ff',
                color: '#00d4ff',
                padding: '8px 12px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Next Tip ➔
            </button>
          </div>
        </section>

        {/* 1. KPI RIBBON */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
          {[
            { label: 'Zone Temperature', val: temperature.toFixed(1), unit: '°C', badge: temperature > 28 ? 'HOT LOAD' : 'OPTIMAL', accent: '#00d4ff', pct: ((temperature - 18) / 18) * 100 },
            { label: 'Relative Humidity', val: humidity.toFixed(1), unit: '% RH', badge: 'SENSOR', accent: '#38bdf8', pct: humidity },
            { label: 'Zone Occupancy', val: occupancy ? 'OCCUPIED' : 'EMPTY', unit: '', badge: 'PIR MOTION', accent: '#10b981', pct: occupancy ? 100 : 12 },
            { label: 'Edge AI Demand', val: coolingDemand.toFixed(2), unit: '/ 1.00', badge: mode === 'AUTO' ? 'AUTO AI' : 'MANUAL', accent: '#f59e0b', pct: coolingDemand * 100 },
            { label: 'HVAC Power Draw', val: powerW.toFixed(0), unit: 'W', badge: 'MAX 1650W', accent: '#f97316', pct: (powerW / 1650) * 100 },
            { label: 'Energy Saved vs Fixed', val: savingsPct.toFixed(1), unit: '%', badge: `${(cumFixedWh - cumActualWh).toFixed(1)} Wh Saved`, accent: '#8b5cf6', pct: savingsPct },
          ].map((k) => (
            <div
              key={k.label}
              style={{
                background: 'var(--bg-panel)',
                border: '1px solid var(--border)',
                borderLeft: `4px solid ${k.accent}`,
                borderRadius: 12,
                padding: '14px 16px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, textTransform: 'uppercase', color: '#7f98ac', fontWeight: 600, marginBottom: 8 }}>
                <span>{k.label}</span>
                <span style={{ background: 'rgba(255,255,255,0.07)', color: '#eaf2f8', padding: '2px 7px', borderRadius: 99, fontSize: 9.5, fontWeight: 700 }}>{k.badge}</span>
              </div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 800 }}>
                {k.val}
                <span style={{ fontSize: 12, color: '#7f98ac', marginLeft: 4, fontWeight: 500 }}>{k.unit}</span>
              </div>
              <div style={{ marginTop: 10, height: 5, background: '#08121e', borderRadius: 99, overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, Math.max(5, k.pct))}%`, height: '100%', background: k.accent, transition: 'width 0.3s ease' }} />
              </div>
            </div>
          ))}
        </section>

        {/* 2. CENTERPIECE: 60-FPS DIGITAL TWIN CANVAS + DUAL-MODE OPERATOR DECK */}
        <section style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 18 }}>
          {/* Left: Animated HVAC & Building Zone Digital Twin */}
          <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid #1c354d' }}>
              <span style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: '#d8e8f4' }}>
                🏭 Interactive Animated HVAC Air Handling Unit (AHU) &amp; Smart Zone Digital Twin
              </span>
              <span className="mono" style={{ fontSize: 11, color: '#00d4ff' }}>
                Fan: {fanRpm} RPM | Damper: {damperPct.toFixed(0)}% ({bladeAngle}°) | Chiller: {compressorOn ? 'ACTIVE' : 'STANDBY'}
              </span>
            </div>
            <div style={{ position: 'relative', width: '100%', height: 420, background: 'radial-gradient(circle at 50% 45%, #0f2338 0%, #07111c 100%)', borderRadius: 12, border: '1px solid #1c354d', overflow: 'hidden' }}>
              <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
            </div>
          </div>

          {/* Right: Dual-Mode Automatic & Manual Control Deck */}
          <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10, borderBottom: '1px solid #1c354d' }}>
              <span style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: '#d8e8f4' }}>
                🎛️ Dual-Mode Operator Control Deck &amp; Scenario Injector
              </span>
              <span style={{ fontSize: 11, color: '#7f98ac' }}>Real-Time MQTT + SQLite Sync</span>
            </div>

            {/* Active Mode Banner */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: mode === 'AUTO' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.14)',
                border: `1px solid ${mode === 'AUTO' ? 'rgba(16, 185, 129, 0.45)' : 'rgba(245, 158, 11, 0.55)'}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: mode === 'AUTO' ? '#10b981' : '#f59e0b' }}>
                  {mode === 'AUTO' ? '🤖 AUTOMATIC MODE — EDGE AI INFERENCE ACTIVE' : '🎛️ MANUAL OVERRIDE MODE — DIRECT OPERATOR CONTROL'}
                </div>
                <div style={{ fontSize: 11, color: '#7f98ac', marginTop: 2 }}>
                  {mode === 'AUTO'
                    ? 'Random Forest Regressor dynamically drives Compressor, Damper & VFD Fan.'
                    : 'Manual sliders unlocked! Follow Steps 2–5 above to test Compressor, Damper & Fan.'}
                </div>
              </div>
              <button
                onClick={() => handleModeSwitch(mode === 'AUTO' ? 'MANUAL' : 'AUTO')}
                style={{
                  background: '#112235',
                  border: '1px solid #00d4ff',
                  color: '#ffffff',
                  padding: '7px 12px',
                  borderRadius: 8,
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Switch Mode ⇄
              </button>
            </div>

            {/* Actuator Control Box */}
            <div style={{ background: '#0b1624', border: '1px solid #193046', borderRadius: 10, padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, color: '#a3c1d6', marginBottom: 10 }}>
                <span>⚡ HVAC ACTUATOR CONTROLS ({mode === 'MANUAL' ? 'UNLOCKED — STEP 2, 3, 4' : 'AI-DRIVEN'})</span>
                <span className="mono" style={{ color: '#7f98ac' }}>AI Threshold: 0.45</span>
              </div>

              <button
                disabled={mode !== 'MANUAL'}
                onClick={handleManualCompToggle}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 8,
                  border: compressorOn ? '1px solid #fdba74' : '1px solid #23405c',
                  background: compressorOn ? 'linear-gradient(135deg, #ea580c, #f97316)' : '#102132',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: mode === 'MANUAL' ? 'pointer' : 'not-allowed',
                  opacity: mode === 'MANUAL' ? 1 : 0.6,
                  marginBottom: 12,
                }}
              >
                ❄️ DX CHILLER COMPRESSOR (1500 W): {compressorOn ? 'ON (ACTIVE)' : 'OFF (STANDBY)'}
              </button>

              <div style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span>Modulating Air Damper Opening (Step 3)</span>
                  <span className="mono" style={{ color: '#00d4ff', fontWeight: 700 }}>{damperPct.toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(damperPct)}
                  disabled={mode !== 'MANUAL'}
                  onChange={(e) => handleManualSlider(Number(e.target.value), fanSpeedPct)}
                />
              </div>

              <div style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span>VFD Supply Fan Motor Speed (Step 4)</span>
                  <span className="mono" style={{ color: '#10b981', fontWeight: 700 }}>{fanSpeedPct.toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(fanSpeedPct)}
                  disabled={mode !== 'MANUAL'}
                  onChange={(e) => handleManualSlider(damperPct, Number(e.target.value))}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginTop: 8 }}>
                <button
                  onClick={() => handleManualPreset(true, 100, 100, 'Max Turbo Cooling')}
                  style={{ background: '#112235', border: '1px solid #213c56', color: '#cfe3f2', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  🚀 Max Turbo Cooling (100%)
                </button>
                <button
                  onClick={() => handleManualPreset(false, 45, 55, 'Eco Fan Ventilation')}
                  style={{ background: '#112235', border: '1px solid #213c56', color: '#cfe3f2', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  🍃 Eco Ventilation Only
                </button>
                <button
                  onClick={() => handleManualPreset(true, 65, 75, 'Balanced Comfort')}
                  style={{ background: '#112235', border: '1px solid #213c56', color: '#cfe3f2', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  ❄️ Balanced Comfort
                </button>
                <button
                  onClick={() => handleManualPreset(false, 0, 0, 'Full HVAC Standby')}
                  style={{ background: '#112235', border: '1px solid #213c56', color: '#cfe3f2', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  🛑 Full HVAC Standby (0W)
                </button>
              </div>
            </div>

            {/* Environmental Scenario Simulator Box */}
            <div style={{ background: '#0b1624', border: '1px solid #193046', borderRadius: 10, padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, color: '#a3c1d6', marginBottom: 10 }}>
                <span>🌡️ ENVIRONMENT SIMULATOR &amp; SCENARIO INJECTOR (STEP 5)</span>
                <span style={{ color: customEnv ? '#f59e0b' : '#10b981', fontSize: 11 }}>
                  {customEnv ? 'Custom Scenario Active' : 'Live Diurnal Stream'}
                </span>
              </div>

              <div style={{ marginBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span>Simulated Zone Temperature (°C)</span>
                  <span className="mono" style={{ color: '#00d4ff', fontWeight: 700 }}>{temperature.toFixed(1)} °C</span>
                </div>
                <input
                  type="range"
                  min="19.0"
                  max="35.0"
                  step="0.1"
                  value={temperature}
                  onChange={(e) => handleEnvChange(Number(e.target.value), humidity, occupancy)}
                />
              </div>

              <div style={{ marginBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span>Simulated Relative Humidity (% RH)</span>
                  <span className="mono" style={{ color: '#38bdf8', fontWeight: 700 }}>{humidity.toFixed(0)} %</span>
                </div>
                <input
                  type="range"
                  min="25"
                  max="90"
                  step="1"
                  value={humidity}
                  onChange={(e) => handleEnvChange(temperature, Number(e.target.value), occupancy)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginTop: 8 }}>
                <button
                  onClick={() => handleEnvChange(31.4, 66, 1, 'Peak Summer Occupied')}
                  style={{ background: '#112235', border: '1px solid #213c56', color: '#cfe3f2', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  ☀️ Peak Summer (31.4°C, Occ)
                </button>
                <button
                  onClick={() => handleEnvChange(23.2, 48, 0, 'Cool Night Empty')}
                  style={{ background: '#112235', border: '1px solid #213c56', color: '#cfe3f2', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  🌙 Cool Night (23.2°C, Empty)
                </button>
                <button
                  onClick={() => handleEnvChange(28.8, 82, 1, 'Humid Crowd Load')}
                  style={{ background: '#112235', border: '1px solid #213c56', color: '#cfe3f2', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  🌧️ Humid Load (28.8°C, 82%)
                </button>
                <button
                  onClick={handleResumeAutoStream}
                  style={{ background: '#063e2e', border: '1px solid #10b981', color: '#ffffff', padding: '6px 8px', borderRadius: 7, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                >
                  🔄 Step 6: Resume Auto AI Stream
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 3. BOTTOM CHARTS & EVENT AUDIT LOG */}
        <section style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.85fr', gap: 16 }}>
          <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: '#d8e8f4', marginBottom: 10 }}>
              📈 Live Sensor Telemetry Trends (SQLite + MQTT)
            </div>
            <SvgLineChart
              data={history}
              keys={['temperature', 'humidity']}
              colors={['#00d4ff', '#f59e0b']}
              labels={['Temperature (°C)', 'Humidity (% RH)']}
              minVal={15}
              maxVal={85}
            />
          </div>

          <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: '#d8e8f4', marginBottom: 10 }}>
              ⚡ HVAC Electrical Power Consumption (Watts)
            </div>
            <SvgLineChart
              data={history}
              keys={['energy_w', 'damper_pct']}
              colors={['#f97316', '#10b981']}
              labels={['Power Draw (W)', 'Damper / Fan (%)']}
              minVal={0}
              maxVal={1700}
            />
          </div>

          <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: '#d8e8f4', marginBottom: 10 }}>
              📋 Live Control &amp; Telemetry Event Log
            </div>
            <div
              className="mono"
              style={{
                height: 225,
                overflowY: 'auto',
                background: '#07101a',
                border: '1px solid #162b40',
                borderRadius: 8,
                padding: 10,
                fontSize: 11,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {logs.map((L, idx) => (
                <div key={idx} style={{ borderBottom: '1px dashed rgba(30,54,77,0.45)', paddingBottom: 4 }}>
                  <span style={{ color: '#64748b', marginRight: 6 }}>[{L.ts}]</span>
                  <span style={{ color: L.tag === 'MANUAL' ? '#f59e0b' : '#10b981', fontWeight: 700, marginRight: 6 }}>
                    [{L.tag}]
                  </span>
                  <span>{L.msg}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
