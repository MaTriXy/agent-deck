#!/usr/bin/env node
/**
 * T3 Code → Work Louder Creator Micro 2 Pro Live RGB LED Bridge + Web Showcase
 *
 * 1. Connects to Work Louder Input's official local JSON-RPC WebSocket API
 *    (ws://127.0.0.1:19147/input), watches live T3 Code thread states in
 *    ~/.t3/userdata/statev2.sqlite, and drives per-key RGB status colors on
 *    the 6 frosted Agent Keys (t3.agent.1 .. t3.agent.6).
 * 2. Listens for `keyTriggered` presses on Agent Keys 1..6 and focuses T3 Code
 *    thread 1..6 (Cmd+1..6).
 * 3. Serves a real-time interactive Showcase & Tester web page at
 *    http://127.0.0.1:4190 with live SSE updates.
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const BASE_DIR = path.dirname(fileURLToPath(import.meta.url));
const WS_URL = "ws://127.0.0.1:19147/input";
const DASHBOARD_PORT = 4190;
const DASHBOARD_HTML = path.join(BASE_DIR, "dashboard.html");
const INPUT_LOG = path.join(os.homedir(), "Library", "Logs", "input", "main.log");
const APP_NAME = "T3 Code LED Bridge";
const T3_DB_PATH = path.join(os.homedir(), ".t3", "userdata", "statev2.sqlite");
const TOKEN_PATH = path.join(BASE_DIR, ".bridge-token.json");
const POLL_MS = 1000;
const COMPLETE_WINDOW_MS = 30 * 60 * 1000;

const EFFECT_OFF = 0;
const EFFECT_SOLID = 1;
const EFFECT_PULSE = 3;

const STATUS_STYLE = {
  thinking: { color: 0x3b82f6, brightness: 1.0, effect: EFFECT_PULSE, speed: 0.65 },
  input:    { color: 0xf59e0b, brightness: 1.0, effect: EFFECT_PULSE, speed: 0.75 },
  error:    { color: 0xef4444, brightness: 1.0, effect: EFFECT_SOLID, speed: 0.5 },
  complete: { color: 0x22c55e, brightness: 0.9, effect: EFFECT_SOLID, speed: 0.5 },
  idle:     { color: 0xe2e8f0, brightness: 0.35, effect: EFFECT_SOLID, speed: 0.5 },
  off:      { color: 0x000000, brightness: 0.0, effect: EFFECT_OFF, speed: 0.5 },
};

const sseClients = new Set();
let latestAgents = Array.from({ length: 6 }, (_, i) => ({ slot: i + 1, title: "", status: "off" }));
let latestLayerIndex = null;

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

function broadcastSSE(payload) {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try { res.write(data); } catch { sseClients.delete(res); }
  }
}

function loadToken() {
  try { return JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8")); } catch { return null; }
}

function saveToken(creds) {
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(creds, null, 2) + "\n", { mode: 0o600 });
}

function readLatestLayerIndex() {
  try {
    const stat = fs.statSync(INPUT_LOG);
    const size = Math.min(stat.size, 8192);
    const buf = Buffer.alloc(size);
    const fd = fs.openSync(INPUT_LOG, "r");
    fs.readSync(fd, buf, 0, size, stat.size - size);
    fs.closeSync(fd);
    const txt = buf.toString("utf8");
    const matches = [...txt.matchAll(/"layer_index":(\d+)/g)];
    if (matches.length > 0) {
      const idx = Number(matches[matches.length - 1][1]);
      if (Number.isInteger(idx) && idx >= 1 && idx <= 6) return idx - 1; // 1-based -> 0-based
    }
  } catch {}
  return latestLayerIndex;
}

function queryTop6Threads() {
  if (!fs.existsSync(T3_DB_PATH)) {
    return Array.from({ length: 6 }, (_, i) => ({ slot: i + 1, title: "", status: "off" }));
  }
  let db;
  try {
    db = new DatabaseSync(T3_DB_PATH, { readOnly: true });
    const rows = db.prepare(`
      SELECT
        t.thread_id AS threadId,
        COALESCE(json_extract(t.payload_json, '$.title'), 'Untitled') AS title,
        t.updated_at AS updatedAt,
        (
          SELECT r.status
          FROM orchestration_v2_projection_runs r
          WHERE r.thread_id = t.thread_id
          ORDER BY r.ordinal DESC
          LIMIT 1
        ) AS runStatus,
        (
          SELECT r.completed_at
          FROM orchestration_v2_projection_runs r
          WHERE r.thread_id = t.thread_id
          ORDER BY r.ordinal DESC
          LIMIT 1
        ) AS completedAt,
        (
          SELECT COUNT(*)
          FROM orchestration_v2_projection_runtime_requests req
          WHERE req.thread_id = t.thread_id AND req.status = 'pending'
        ) AS pendingRequests
      FROM orchestration_v2_projection_threads t
      WHERE COALESCE(json_extract(t.payload_json, '$.lineage.relationshipToParent'), '') != 'subagent'
        AND COALESCE(json_extract(t.payload_json, '$.archivedAt'), '') = ''
      ORDER BY t.updated_at DESC
      LIMIT 6
    `).all();

    const now = Date.now();
    const out = [];
    for (let i = 0; i < 6; i++) {
      const row = rows[i];
      if (!row) {
        out.push({ slot: i + 1, title: "", status: "off" });
        continue;
      }
      let status = "idle";
      if (row.pendingRequests > 0 || row.runStatus === "waiting") {
        status = "input";
      } else if (["queued", "preparing", "starting", "running"].includes(row.runStatus)) {
        status = "thinking";
      } else if (row.runStatus === "failed") {
        status = "error";
      } else if (row.runStatus === "completed") {
        const ts = Date.parse(row.completedAt || row.updatedAt || "");
        status = Number.isFinite(ts) && now - ts <= COMPLETE_WINDOW_MS ? "complete" : "idle";
      }
      out.push({ slot: i + 1, title: String(row.title).slice(0, 48), status });
    }
    return out;
  } catch (err) {
    log("SQLite read error:", err.message);
    return null;
  } finally {
    try { db?.close(); } catch {}
  }
}

function focusT3Thread(slotNumber) {
  const script = `
    tell application "T3 Code (Nightly)" to activate
    delay 0.08
    tell application "System Events"
      keystroke "${slotNumber}" using command down
    end tell
  `;
  execFile("osascript", ["-e", script], (err) => {
    if (err) log(`focusT3Thread(${slotNumber}) error:`, err.message);
    else log(`Focused T3 Code thread slot #${slotNumber}`);
  });
}

function startDashboardServer() {
  const MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".mp4": "video/mp4",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
  };
  const DOCS_DIR = path.join(BASE_DIR, "docs");
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    if (urlPath === "/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      });
      sseClients.add(res);
      res.write(`data: ${JSON.stringify({ type: "state", agents: latestAgents, layerIndex: latestLayerIndex })}\n\n`);
      req.on("close", () => sseClients.delete(res));
      return;
    }
    if (urlPath === "/showcase") {
      res.writeHead(302, { Location: "/showcase/" });
      res.end();
      return;
    }
    if (urlPath.startsWith("/showcase/")) {
      const rel = urlPath.slice("/showcase/".length) || "index.html";
      const filePath = path.resolve(DOCS_DIR, rel);
      if (!filePath.startsWith(DOCS_DIR)) { res.writeHead(403); res.end("Forbidden"); return; }
      try {
        const data = fs.readFileSync(filePath);
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
      return;
    }
    if (urlPath === "/" || urlPath === "/index.html") {
      try {
        const html = fs.readFileSync(DASHBOARD_HTML, "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
      } catch (err) {
        res.writeHead(500);
        res.end("Dashboard file missing: " + err.message);
      }
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  server.listen(DASHBOARD_PORT, "127.0.0.1", () => {
    log(`Live Showcase & Tester running at http://127.0.0.1:${DASHBOARD_PORT}`);
  });
}

class BridgeClient {
  constructor() {
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.deviceId = null;
    this.lastStates = Array(6).fill(null);
    this.lastSnapshotJson = "";
    this.pollTimer = null;
    this.reconnectTimer = null;
  }

  start() {
    this.connect();
    // Keep dashboard SSE fresh even if Input app isn't open
    setInterval(() => this.pollDashboardOnly(), POLL_MS);
  }

  extractLayerIndex(info) {
    if (!info || typeof info !== "object") return null;
    const ds = info.deviceStatus;
    if (ds && typeof ds.selectedLayerIndex === "number" && Number.isInteger(ds.selectedLayerIndex)) {
      return ds.selectedLayerIndex >= 1 ? ds.selectedLayerIndex - 1 : ds.selectedLayerIndex;
    }
    for (const k of ["selectedLayerIndex", "activeLayerIndex", "layerIndex", "layer_index"]) {
      const v = info[k];
      if (typeof v === "number" && Number.isInteger(v)) {
        return v >= 1 ? v - 1 : v;
      }
    }
    return null;
  }

  applyDeviceInfo(info) {
    const idx = this.extractLayerIndex(info);
    if (idx !== null && idx >= 0 && idx < 6 && idx !== latestLayerIndex) {
      latestLayerIndex = idx;
      log(`Instant layer update -> Layer ${idx + 1}`);
      broadcastSSE({ type: "state", agents: latestAgents, layerIndex: latestLayerIndex });
    }
  }

  pollDashboardOnly() {
    const agents = queryTop6Threads();
    if (agents) latestAgents = agents;
    const snap = JSON.stringify({ agents: latestAgents, layerIndex: latestLayerIndex });
    if (snap !== this.lastSnapshotJson) {
      this.lastSnapshotJson = snap;
      broadcastSSE({ type: "state", agents: latestAgents, layerIndex: latestLayerIndex });
    }
  }

  scheduleReconnect(delayMs = 3000) {
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; }
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  connect() {
    log(`Connecting to ${WS_URL} ...`);
    const ws = new WebSocket(WS_URL);
    this.ws = ws;

    ws.addEventListener("open", async () => {
      log("Connected to Work Louder Input WebSocket");
      try {
        await this.authenticateOrAuthorize();
        await this.refreshDevice();
        this.lastStates = Array(6).fill(null);
        await this.syncLeds();
        this.pollTimer = setInterval(() => this.syncLeds(), POLL_MS);
      } catch (err) {
        log("Setup error:", err.message);
        ws.close();
      }
    });

    ws.addEventListener("message", (ev) => {
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }

      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`));
        else resolve(msg.result);
        return;
      }

      if (msg.method === "devicesUpdated") {
        const devs = msg.params?.devices || [];
        const micro = devs.find((d) => String(d.deviceType).includes("creator_micro")) || devs[0];
        this.deviceId = micro ? micro.id : null;
        this.lastStates = Array(6).fill(null);
        log("Devices updated -> active deviceId:", this.deviceId);
        if (this.deviceId) {
          this.fetchInitialDeviceInfo();
          this.syncLeds();
        }
      } else if (msg.method === "deviceInfoChanged") {
        const info = msg.params?.deviceInfo;
        log("deviceInfoChanged:", JSON.stringify(info));
        this.applyDeviceInfo(info);
      } else if (msg.method === "keyTriggered") {
        const { identifier, action } = msg.params || {};
        broadcastSSE({ type: "keyTriggered", identifier, action });
        if (action === "press" || action === "click") {
          const m = /^t3\.agent\.([1-6])$/.exec(identifier || "");
          if (m) focusT3Thread(Number(m[1]));
        }
      }
    });

    ws.addEventListener("close", (ev) => {
      log(`WebSocket closed (${ev.code} ${ev.reason || ""})`);
      for (const { reject } of this.pending.values()) reject(new Error("WebSocket closed"));
      this.pending.clear();
      this.scheduleReconnect(3000);
    });

    ws.addEventListener("error", () => {});
  }

  rpc(method, params) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return reject(new Error("WebSocket not open"));
      }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      const req = params !== undefined
        ? { jsonrpc: "2.0", id, method, params }
        : { jsonrpc: "2.0", id, method };
      this.ws.send(JSON.stringify(req));
    });
  }

  async authenticateOrAuthorize() {
    const creds = loadToken();
    if (creds?.applicationId && creds?.token) {
      try {
        await this.rpc("authenticate", { applicationId: creds.applicationId, token: creds.token });
        log("Authenticated with saved InputKit token");
        return;
      } catch (err) {
        log("Saved token rejected, requesting fresh authorization:", err.message);
      }
    }
    log("Requesting authorization in Work Louder Input...");
    const res = await this.rpc("requestAuthorization", { applicationName: APP_NAME });
    if (res?.applicationId && res?.token) {
      saveToken({ applicationId: res.applicationId, token: res.token });
      log("Authorization approved & token saved!");
    } else {
      throw new Error("Authorization response missing credentials");
    }
  }

  async refreshDevice() {
    const devs = await this.rpc("getDevices");
    const micro = (devs || []).find((d) => String(d.deviceType).includes("creator_micro")) || (devs || [])[0];
    this.deviceId = micro ? micro.id : null;
    log("Connected devices:", JSON.stringify(devs), "-> selected:", this.deviceId);
    if (this.deviceId) await this.fetchInitialDeviceInfo();
  }

  async fetchInitialDeviceInfo() {
    if (!this.deviceId) return;
    try {
      const info = await this.rpc("getDeviceInfo", { deviceId: this.deviceId });
      log("Initial deviceInfo:", JSON.stringify(info));
      this.applyDeviceInfo(info);
    } catch (err) {
      log("getDeviceInfo error:", err.message);
    }
  }

  async syncLeds() {
    if (!this.deviceId || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const agents = queryTop6Threads();
    if (!agents) return;
    latestAgents = agents;

    for (let i = 0; i < 6; i++) {
      const st = agents[i].status;
      if (st === this.lastStates[i]) continue;
      const style = STATUS_STYLE[st] || STATUS_STYLE.off;
      const identifier = `t3.agent.${i + 1}`;
      try {
        await this.rpc("setKeyLighting", {
          deviceId: this.deviceId,
          identifier,
          isRegex: false,
          color: style.color,
          brightness: style.brightness,
          effect: style.effect,
          speed: style.speed,
        });
        this.lastStates[i] = st;
        log(`LED ${identifier} -> ${st}`);
      } catch (err) {
        if (!String(err.message).includes("-32009")) {
          log(`setKeyLighting(${identifier}) error:`, err.message);
        }
      }
    }
  }
}

startDashboardServer();
new BridgeClient().start();
