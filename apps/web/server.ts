import { existsSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import next from "next";
import { WebSocket, WebSocketServer } from "ws";
import { type HubSocket } from "./lib/bridge-hub";
import { BRIDGE_WS_PATH } from "./lib/bridge-protocol";
import { getBridgeHub } from "./lib/bridge-runtime";
import { VoiceSttSession, parseBrowserVoiceMessage } from "./lib/voice-stt-session";
import { VoiceTtsSession, parseBrowserTtsMessage } from "./lib/voice-tts-session";

const projectDir = dirname(fileURLToPath(import.meta.url));
const repoEnvFile = resolve(projectDir, "..", "..", ".env.local");
if (existsSync(repoEnvFile)) {
  const loadEnvFile = (
    process as typeof process & { loadEnvFile?: (filename?: string) => void }
  ).loadEnvFile;
  loadEnvFile?.call(process, repoEnvFile);
  console.log("Loaded repository .env.local for server configuration.");
}

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.DISHA_HOST ?? "127.0.0.1";
const port = Number.parseInt(process.env.PORT ?? "3000", 10);

const hub = getBridgeHub();
const wss = new WebSocketServer({ noServer: true });
const voiceWss = new WebSocketServer({ noServer: true });
const voiceTtsWss = new WebSocketServer({ noServer: true });
const VOICE_STT_WS_PATH = "/ws/voice-stt";
const VOICE_TTS_WS_PATH = "/ws/voice-tts";

function toHubSocket(ws: WebSocket): HubSocket {
  return {
    send(message) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(message);
      }
    },
    onMessage(handler) {
      ws.on("message", (data) => handler(data.toString()));
    },
    onClose(handler) {
      ws.on("close", () => handler());
    },
    close() {
      ws.close();
    },
  };
}

wss.on("connection", (ws) => {
  hub.connect(toHubSocket(ws));
});

voiceWss.on("connection", (ws, request) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  const language = url.searchParams.get("language") ?? "en";
  let session: VoiceSttSession | null = null;

  const send = (payload: unknown) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  };

  try {
    session = new VoiceSttSession((event) => send(event));
  } catch (err) {
    console.warn("[disha-voice-stt] session init failed", err);
    send({ type: "error", code: "missing_config", message: "Sarvam STT is not configured on the server." });
    ws.close();
    return;
  }

  void session.start(language).catch((err) => {
    console.warn("[disha-voice-stt] start failed", err);
    send({ type: "error", code: "upstream", message: "Could not start realtime STT session." });
  });

  ws.on("message", (raw) => {
    const msg = parseBrowserVoiceMessage(raw.toString());
    if (!msg || !session) return;
    if (msg.type === "start") {
      // already started; ignore for now
      return;
    }
    if (msg.type === "audio") {
      if (msg.data) session.sendAudio(msg.data, msg.sampleRate ?? 16000);
      return;
    }
    if (msg.type === "stop") {
      session.stop();
    }
  });

  ws.on("close", () => {
    session?.close();
    session = null;
  });

  ws.on("error", () => {
    session?.close();
    session = null;
  });
});

voiceTtsWss.on("connection", (ws, request) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  const language = url.searchParams.get("language") ?? "en";
  let session: VoiceTtsSession | null = null;
  const send = (payload: unknown) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload)); };
  try {
    session = new VoiceTtsSession((event) => send(event));
  } catch (err) {
    console.warn("[disha-voice-tts] session init failed", err);
    send({ type: "error", code: "missing_config", message: "Sarvam TTS is not configured on the server." });
    ws.close();
    return;
  }
  void session.start(language).catch((err) => {
    console.warn("[disha-voice-tts] start failed", err);
    send({ type: "error", code: "upstream", message: "Could not start realtime TTS session." });
  });
  ws.on("message", (raw) => {
    const msg = parseBrowserTtsMessage(raw.toString());
    if (!msg || !session) return;
    if (msg.type === "text") session.sendText(msg.text, msg.flush ?? true);
    if (msg.type === "flush") session.flush();
    if (msg.type === "stop") session.stop();
  });
  ws.on("close", () => { session?.stop(); session = null; });
  ws.on("error", () => { session?.stop(); session = null; });
});

const server = createServer((request, response) => {
  void handleNextRequest(request, response).catch((error: unknown) => {
    console.error("Next.js request failed", error);
    if (!response.headersSent) {
      response.statusCode = 500;
      response.end("Internal Server Error");
    }
  });
});

server.on("upgrade", (request, socket, head) => {
  let pathname: string;
  try {
    pathname = new URL(
      request.url ?? "/",
      `http://${request.headers.host ?? "localhost"}`,
    ).pathname;
  } catch {
    return;
  }
  if (pathname === BRIDGE_WS_PATH) {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
    return;
  }
  if (pathname === VOICE_STT_WS_PATH) {
    voiceWss.handleUpgrade(request, socket, head, (ws) => {
      voiceWss.emit("connection", ws, request);
    });
    return;
  }
  if (pathname === VOICE_TTS_WS_PATH) {
    voiceTtsWss.handleUpgrade(request, socket, head, (ws) => {
      voiceTtsWss.emit("connection", ws, request);
    });
    return;
  }
});

const app = next({
  dev,
  dir: projectDir,
  hostname,
  port,
  httpServer: server,
  turbopack: dev,
});
const nextHandler = app.getRequestHandler();

function handleNextRequest(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  return nextHandler(request, response);
}

const shutdown = (): void => {
  hub.close();
  wss.close();
  voiceWss.close();
  voiceTtsWss.close();
  server.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

app
  .prepare()
  .then(() => {
    server.listen(port, hostname, () => {
      console.log(
        `Disha server listening at http://${hostname}:${port} (${dev ? "dev" : "production"})`,
      );
    });
  })
  .catch((error: unknown) => {
    console.error("Disha server failed to start", error);
    process.exit(1);
  });
