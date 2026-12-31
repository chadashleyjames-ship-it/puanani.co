/**
 * Punani local bridge
 * - Serves the web app
 * - Proxies browser WebSocket → xAI realtime (adds Authorization header)
 *
 * Setup:
 *   1. Put your key in key.txt  (one line, starts with xai-...)
 *   2. npm install
 *   3. node server.js
 *   4. Chrome → http://127.0.0.1:8080
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = process.env.PORT || 8080;
const AGENT_ID = process.env.PUNANI_AGENT_ID || "agent_XZq6mpscCl5zaFI4";

function loadKey() {
  if (process.env.XAI_API_KEY) return process.env.XAI_API_KEY.trim();
  const keyPath = path.join(__dirname, "key.txt");
  if (fs.existsSync(keyPath)) {
    return fs.readFileSync(keyPath, "utf8").trim().split(/\r?\n/)[0].trim();
  }
  return "";
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath === "/") urlPath = "/punani-agent.html";
  const safe = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(__dirname, safe);

  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found: " + urlPath + "\n\nOpen http://127.0.0.1:" + PORT + "/");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (browserWs) => {
  const apiKey = loadKey();
  if (!apiKey) {
    browserWs.send(
      JSON.stringify({
        type: "error",
        error: {
          message:
            "No API key. Create key.txt in this folder with your xai- key on one line, then restart node server.js",
        },
      })
    );
    browserWs.close();
    return;
  }

  const xaiUrl =
    "wss://api.x.ai/v1/realtime?agent_id=" + encodeURIComponent(AGENT_ID);
  const xaiWs = new WebSocket(xaiUrl, {
    headers: { Authorization: "Bearer " + apiKey },
  });

  xaiWs.on("open", () => {
    browserWs.send(JSON.stringify({ type: "proxy.connected" }));
  });

  xaiWs.on("message", (data) => {
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(data.toString());
    }
  });

  xaiWs.on("error", (err) => {
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(
        JSON.stringify({
          type: "error",
          error: { message: "xAI socket error: " + (err.message || String(err)) },
        })
      );
    }
  });

  xaiWs.on("close", () => {
    if (browserWs.readyState === WebSocket.OPEN) browserWs.close();
  });

  browserWs.on("message", (data) => {
    if (xaiWs.readyState === WebSocket.OPEN) {
      xaiWs.send(data.toString());
    }
  });

  browserWs.on("close", () => {
    try {
      xaiWs.close();
    } catch (_) {}
  });
});
const PORT = process.env.PORT || 8888;
server.listen(PORT, "0.0.0.0", () => {
  const keyOk = !!loadKey();
  console.log("");
  console.log("Punani bridge running");
  console.log("  Open:  http://127.0.0.1:" + PORT + "/");
  console.log("  Agent: " + AGENT_ID);
  console.log("  API key: " + (keyOk ? "found" : "MISSING — put xai- key in key.txt"));
  console.log("");
  if (!keyOk) {
    console.log("Create key.txt in this folder with one line:");
    console.log("  xai-your-key-here");
    console.log("Then stop this (Ctrl+C) and run: node server.js");
    console.log("");
  }
});
