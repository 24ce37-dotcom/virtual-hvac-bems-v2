import { NextResponse } from 'next/server';
import { execFile } from 'child_process';
import path from 'path';
import fs from 'fs';

export const dynamic = 'force-dynamic';

function getPythonExe() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const py311 = path.join(localAppData, 'Programs', 'Python', 'Python311', 'python.exe');
  if (fs.existsSync(py311)) return py311;
  return 'python';
}

export async function GET() {
  const dbPath = path.resolve(process.cwd(), '..', 'code', 'hvac_log.db');
  const pyExe = getPythonExe();

  const pyScript = `
import sqlite3, json, sys
db_path = sys.argv[1]
try:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("SELECT * FROM hvac_log ORDER BY id DESC LIMIT 50")
    rows = [dict(r) for r in cur.fetchall()][::-1]
    conn.close()
    print(json.dumps({"ok": True, "rows": rows}))
except Exception as e:
    print(json.dumps({"ok": False, "error": str(e), "rows": []}))
`;

  return new Promise((resolve) => {
    execFile(pyExe, ['-c', pyScript, dbPath], { timeout: 4000 }, (err, stdout) => {
      if (err) {
        resolve(NextResponse.json({ ok: false, rows: [] }));
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve(NextResponse.json(parsed));
      } catch (e) {
        resolve(NextResponse.json({ ok: false, rows: [] }));
      }
    });
  });
}

export async function POST(request) {
  try {
    const body = await request.json();
    const pyExe = getPythonExe();
    const payloadStr = JSON.stringify(body);

    const pyPublish = `
import sys, paho.mqtt.publish as publish
publish.single("hvac/command/override", payload=sys.argv[1], hostname="localhost", port=1883)
print("OK")
`;
    return new Promise((resolve) => {
      execFile(pyExe, ['-c', pyPublish, payloadStr], { timeout: 3000 }, (err) => {
        resolve(NextResponse.json({ ok: !err, dispatched: body }));
      });
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}

