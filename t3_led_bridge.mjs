#!/usr/bin/env node
/**
 * T3 Code → Work Louder Creator Micro 2 Pro light bridge + live tester
 *
 * 1. Lights the six frosted keys of layer 1 through Work Louder Input's local
 *    API (ws://127.0.0.1:19147/input). Red needs you, amber is working, green
 *    is finished, dim white is quiet, dark is not connected.
 * 2. A T3 Code window that runs the matching custom frontend reports the lights
 *    of every connected machine to POST /deck, and opens threads when a key is
 *    tapped (it listens to /events). Without one, only this computer's lights
 *    work, read from ~/.t3/userdata/statev2.sqlite.
 * 3. Serves the live tester at http://127.0.0.1:4192.
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { DECK_KEYS, LIGHTS, allOff, localDeck, parseReport, pressedKey } from "./deck_state.mjs";

const BASE_DIR = path.dirname(fileURLToPath(import.meta.url));
const WS_URL = process.env.DECK_INPUT_URL ?? "ws://127.0.0.1:19147/input";
const DASHBOARD_PORT = Number(process.env.DECK_PORT ?? 4192);
const DASHBOARD_HTML = path.join(BASE_DIR, "dashboard.html");
const LAYERS_JS = path.join(BASE_DIR, "docs", "layers.js");
const INPUT_LOG = path.join(os.homedir(), "Library", "Logs", "input", "main.log");
const APP_NAME = "T3 Code LED Bridge";
const T3_DB_PATH =
  process.env.DECK_T3_DB ?? path.join(os.homedir(), ".t3", "userdata", "statev2.sqlite");
const TOKEN_PATH = process.env.DECK_TOKEN_PATH ?? path.join(BASE_DIR, ".bridge-token.json");
const T3_APP = "T3 Code (Nightly)";
/** Only the T3 desktop window may report lights. A web page in a browser may not. */
const T3_ORIGINS = new Set(
  ["t3code://app", process.env.DECK_EXTRA_ORIGIN].filter((origin) => origin !== undefined),
);
const MAX_REPORT_BYTES = 4096;
const POLL_MS = 1000;
/** After the keyboard refuses a light. It allows only 40 requests in 10 seconds. */
const RETRY_LIGHT_MS = 15_000;
/** After an unanswered permission request, so the popup doesn't keep coming back. */
const ASK_AGAIN_MS = 10 * 60 * 1000;
const sseClients = new Set();
/** Open T3 windows, which hear about key taps and report every machine. */
const t3Clients = new Set();
let reported = null;
let deck = allOff();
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

function readLocalDeck() {
  if (!fs.existsSync(T3_DB_PATH)) return allOff();
  let db;
  try {
    db = new DatabaseSync(T3_DB_PATH, { readOnly: true });
    const rows = db.prepare(`
      SELECT
        json_extract(t.payload_json, '$.lastVisitedAt') AS lastVisitedAt,
        r.status AS runStatus,
        r.completed_at AS completedAt,
        (
          SELECT COUNT(*)
          FROM orchestration_v2_projection_runtime_requests req
          WHERE req.thread_id = t.thread_id AND req.status = 'pending'
        ) AS pendingRequests
      FROM (
        SELECT * FROM orchestration_v2_projection_threads
        WHERE archived_at IS NULL AND deleted_at IS NULL
        ORDER BY updated_at DESC
        LIMIT 200
      ) t
      LEFT JOIN orchestration_v2_projection_runs r ON r.thread_id = t.thread_id
        AND r.ordinal = (
          SELECT MAX(ordinal) FROM orchestration_v2_projection_runs WHERE thread_id = t.thread_id
        )
      WHERE COALESCE(json_extract(t.payload_json, '$.lineage.relationshipToParent'), '') != 'subagent'
        AND json_extract(t.payload_json, '$.delegatedFrom') IS NULL
        AND COALESCE(json_extract(t.payload_json, '$.settledOverride'), '') != 'settled'
        AND COALESCE(json_extract(t.payload_json, '$.snoozedUntil'), '') < ?
    `).all(new Date().toISOString());
    return localDeck(rows);
  } catch (err) {
    log("SQLite read error:", err.message);
    return null;
  } finally {
    try { db?.close(); } catch {}
  }
}

/** The T3 window knows every machine, so its report wins while one is open. */
function refreshDeck() {
  deck = (t3Clients.size > 0 ? reported : null) ?? readLocalDeck() ?? deck;
}

const stateMessage = () => ({
  type: "state",
  deck,
  linked: t3Clients.size > 0 && reported !== null,
  layerIndex: latestLayerIndex,
});

/** Brings T3 to the front; its window opens the right thread itself. */
function focusT3() {
  execFile("open", ["-a", T3_APP], (err) => {
    if (err) log("Could not open T3 Code:", err.message);
  });
}

/** Reads a report from the T3 window, or answers why not. */
function receiveReport(req, res, client) {
  let body = "";
  req.setEncoding("utf8");
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > MAX_REPORT_BYTES) {
      res.writeHead(413);
      res.end();
      req.destroy();
    }
  });
  req.on("end", () => {
    if (res.writableEnded) return;
    let next = null;
    try { next = parseReport(JSON.parse(body)); } catch {}
    if (next === null) {
      res.writeHead(400);
      res.end();
      return;
    }
    reported = next;
    res.writeHead(204);
    res.end();
    void client.syncLeds();
    client.pollDashboardOnly();
  });
}

function startDashboardServer(client) {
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
  const hosts = new Set([`127.0.0.1:${DASHBOARD_PORT}`, `localhost:${DASHBOARD_PORT}`]);
  const server = http.createServer((req, res) => {
    // A web page that points its own name at this computer gets nothing.
    if (!hosts.has(req.headers.host)) { res.writeHead(403); res.end("Forbidden"); return; }
    const urlPath = (req.url || "/").split("?")[0];
    const fromT3 = T3_ORIGINS.has(req.headers.origin);
    if (fromT3) {
      res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
      res.setHeader("Vary", "Origin");
    }
    if (urlPath === "/deck") {
      if (!fromT3) { res.writeHead(403); res.end("Forbidden"); return; }
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Allow-Private-Network": "true",
        });
        res.end();
        return;
      }
      if (req.method !== "POST") { res.writeHead(405); res.end(); return; }
      receiveReport(req, res, client);
      return;
    }
    if (urlPath === "/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      });
      sseClients.add(res);
      if (fromT3) t3Clients.add(res);
      res.write(`data: ${JSON.stringify(stateMessage())}\n\n`);
      req.on("close", () => {
        sseClients.delete(res);
        t3Clients.delete(res);
        if (t3Clients.size === 0) reported = null;
      });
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
    const page = { "/": DASHBOARD_HTML, "/index.html": DASHBOARD_HTML, "/layers.js": LAYERS_JS }[urlPath];
    if (page !== undefined) {
      try {
        const html = fs.readFileSync(page, "utf8");
        res.writeHead(200, { "Content-Type": MIME[path.extname(page)] });
        res.end(html);
      } catch (err) {
        res.writeHead(500);
        res.end("Missing file: " + err.message);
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
    this.lastLights = {};
    this.retryLightAt = {};
    this.lastSnapshotJson = "";
    this.syncing = false;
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
      broadcastSSE(stateMessage());
    }
  }

  pollDashboardOnly() {
    refreshDeck();
    const snap = JSON.stringify(stateMessage());
    if (snap !== this.lastSnapshotJson) {
      this.lastSnapshotJson = snap;
      broadcastSSE(stateMessage());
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
        this.lastLights = {};
        this.retryLightAt = {};
        await this.syncLeds();
        this.pollTimer = setInterval(() => this.syncLeds(), POLL_MS);
      } catch (err) {
        log("Setup error:", err.message);
        this.retryMs = loadToken() ? 3000 : 60_000;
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
        this.lastLights = {};
        this.retryLightAt = {};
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
        const key = pressedKey(identifier, action);
        if (key !== null) {
          log(`Tapped ${key}`);
          focusT3();
        }
      }
    });

    ws.addEventListener("close", (ev) => {
      log(`WebSocket closed (${ev.code} ${ev.reason || ""})`);
      for (const { reject } of this.pending.values()) reject(new Error("WebSocket closed"));
      this.pending.clear();
      this.scheduleReconnect(this.retryMs ?? 3000);
      this.retryMs = undefined;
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
    if (Date.now() - (this.askedAt ?? 0) < ASK_AGAIN_MS) throw new Error("Not allowed yet");
    log("Requesting authorization in Work Louder Input...");
    this.askedAt = Date.now();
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
    if (this.syncing || !this.deviceId || this.ws?.readyState !== WebSocket.OPEN) return;
    this.syncing = true;
    try {
      refreshDeck();
      for (const key of DECK_KEYS) {
        const { light } = deck[key];
        if (this.lastLights[key] === light) continue;
        if (Date.now() < (this.retryLightAt[key] ?? 0)) continue;
        const { color, brightness, effect, speed } = LIGHTS[light];
        try {
          await this.rpc("setKeyLighting", {
            deviceId: this.deviceId,
            identifier: `deck.${key}`,
            isRegex: false,
            color,
            brightness,
            effect,
            speed,
          });
          this.lastLights[key] = light;
          log(`Light ${key} -> ${light}`);
        } catch (err) {
          // -32009: the installed layout has no such key, so ask again less often.
          if (String(err.message).startsWith("-32009")) {
            log(`Key deck.${key} is not on the pad. Install the layout with build_profiles.py.`);
            this.lastLights[key] = light;
          } else {
            log(`Light ${key} failed:`, err.message);
            this.retryLightAt[key] = Date.now() + RETRY_LIGHT_MS;
          }
        }
      }
    } finally {
      this.syncing = false;
    }
  }
}

const bridge = new BridgeClient();
startDashboardServer(bridge);
bridge.start();
