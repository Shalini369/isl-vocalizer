const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const express = require("express");
const { WebSocketServer, WebSocket } = require("ws");
const QRCode = require("qrcode");

/**
 * Load key=value pairs from .env.local into process.env if not already set.
 */
function loadEnvLocal() {
  const envPath = path.join(__dirname, ".env.local");
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      const value = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, "");
      if (key && !(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch (err) {
    console.warn("Could not read .env.local:", err.message);
  }
}

loadEnvLocal();

const HOST = "0.0.0.0";
const HTTP_PORT = Number(process.env.PORT) || 3000;
const WS_PORT = Number(process.env.WS_PORT) || 8080;

const BLOCKED_PREFIXES = [
  "/server.js",
  "/package.json",
  "/package-lock.json",
  "/node_modules",
  "/.git",
  "/.env",
];

/**
 * Collect all non-internal IPv4 LAN addresses, prioritizing 192.168.x.x.
 */
function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.internal) {
        addresses.push({ name, address: entry.address });
      }
    }
  }

  addresses.sort((a, b) => {
    const score = (ip) => {
      if (ip.startsWith("192.168.")) return 0;
      if (ip.startsWith("10.")) return 1;
      return 2;
    };
    return score(a.address) - score(b.address);
  });

  return addresses;
}

const app = express();

// Prevent exposing server/package/env/git files over HTTP
app.use((req, res, next) => {
  const reqPath = req.path.toLowerCase();
  if (BLOCKED_PREFIXES.some((prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`) || reqPath.startsWith("/.env"))) {
    return res.status(404).sendFile(path.join(__dirname, "404.html"));
  }
  return next();
});

// Expose public Supabase URL + publishable key loaded from .env.local
app.get("/api/supabase-config", (req, res) => {
  res.json({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
  });
});

// Expose LAN IPv4, WebSocket URL, and QR SVG for the UI
app.get("/api/network-info", async (req, res) => {
  const lanList = getLanAddresses();
  const primaryIp = lanList[0]?.address || "127.0.0.1";
  const displayUrl = `http://${primaryIp}:${HTTP_PORT}/?mode=display`;
  const controllerUrl = `http://${primaryIp}:${HTTP_PORT}/?mode=controller`;
  const wsUrl = `ws://${primaryIp}:${WS_PORT}`;

  let controllerQrSvg = "";
  try {
    controllerQrSvg = await QRCode.toString(controllerUrl, {
      type: "svg",
      margin: 1,
      width: 160,
      color: {
        dark: "#e2e8f0",
        light: "#00000000",
      },
    });
  } catch (err) {
    console.warn("QR SVG generation warning:", err.message);
  }

  res.json({
    httpPort: HTTP_PORT,
    wsPort: WS_PORT,
    primaryIp,
    lanIps: lanList,
    displayUrl,
    controllerUrl,
    wsUrl,
    controllerQrSvg,
  });
});

app.use(express.static(__dirname, { extensions: ["html"] }));

app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, "404.html"));
});

const httpServer = http.createServer(app);

// WebSocket Server bound to 0.0.0.0:8080
const wss = new WebSocketServer({ host: HOST, port: WS_PORT });

let lastDisplayState = {
  type: "STATUS",
  status: "idle",
  label: "Display Idle (Blank)",
  currentItem: "—",
  index: 0,
  total: 12,
};

function getClientCounts() {
  let displays = 0;
  let controllers = 0;
  for (const client of wss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    if (client.role === "display") displays += 1;
    if (client.role === "controller") controllers += 1;
  }
  return { displays, controllers };
}

function safeSend(client, data) {
  if (client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify(data));
  }
}

function broadcast(data, filterFn = () => true) {
  const payload = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN && filterFn(client)) {
      client.send(payload);
    }
  }
}

function broadcastClientCounts() {
  broadcast({ type: "CLIENTS", ...getClientCounts() });
}

wss.on("connection", (ws) => {
  ws.role = "unknown";
  ws.isAlive = true;

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  safeSend(ws, {
    type: "WELCOME",
    wsPort: WS_PORT,
    state: lastDisplayState,
    clients: getClientCounts(),
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== "string") return;

    if (msg.type === "REGISTER") {
      ws.role = msg.role === "controller" ? "controller" : "display";
      broadcastClientCounts();
      if (ws.role === "controller") {
        safeSend(ws, lastDisplayState);
      }
    } else if (msg.type === "START") {
      broadcast(
        { type: "START", msgId: msg.msgId, timestamp: Date.now() },
        (client) => client.role === "display" || client.role === "unknown"
      );
    } else if (msg.type === "STOP") {
      lastDisplayState = {
        type: "STATUS",
        status: "idle",
        label: "Display Idle (Blank)",
        currentItem: "—",
        index: 0,
        total: 12,
      };
      broadcast(
        { type: "STOP", msgId: msg.msgId, timestamp: Date.now() },
        (client) => client.role === "display" || client.role === "unknown"
      );
      broadcast(lastDisplayState, (client) => client.role === "controller");
    } else if (msg.type === "STATUS") {
      lastDisplayState = {
        type: "STATUS",
        msgId: msg.msgId,
        status: msg.status || "idle",
        label: msg.label || "Display Idle (Blank)",
        currentItem: msg.currentItem || "—",
        index: Number(msg.index) || 0,
        total: Number(msg.total) || 12,
      };
      broadcast(lastDisplayState, (client) => client.role === "controller");
    } else if (msg.type === "PING") {
      safeSend(ws, { type: "PONG", timestamp: Date.now() });
    }
  });

  ws.on("close", () => {
    broadcastClientCounts();
  });
});

// Keepalive heartbeat for LAN/hotspot mobile clients
const heartbeatInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on("close", () => {
  clearInterval(heartbeatInterval);
});

httpServer.listen(HTTP_PORT, HOST, async () => {
  const lanList = getLanAddresses();
  const primaryIp = lanList[0]?.address || "127.0.0.1";
  const controllerUrl = `http://${primaryIp}:${HTTP_PORT}/?mode=controller`;

  console.log("\n========================================================");
  console.log("  ISL Vocalizer — Local Dual-Screen WebSocket Server");
  console.log("========================================================");
  console.log(`  Local HTTP:       http://localhost:${HTTP_PORT}/`);
  console.log(`  Local WebSocket:  ws://localhost:${WS_PORT}`);

  if (lanList.length > 0) {
    console.log("\n  LAN Addresses (same Wi-Fi / Hotspot):");
    for (const { name, address } of lanList) {
      console.log(`  [${name}]`);
      console.log(`    Display:    http://${address}:${HTTP_PORT}/?mode=display`);
      console.log(`    Controller: http://${address}:${HTTP_PORT}/?mode=controller`);
      console.log(`    WebSocket:  ws://${address}:${WS_PORT}`);
    }
  } else {
    console.log("\n  No external LAN IPv4 address detected.");
  }

  try {
    const qrTerminal = await QRCode.toString(controllerUrl, {
      type: "terminal",
      small: true,
    });
    console.log(`\n  Scan on Phone for Controller (${controllerUrl}):\n`);
    console.log(qrTerminal);
  } catch (err) {
    console.warn("Could not render terminal QR:", err.message);
  }
  console.log("========================================================\n");
});
