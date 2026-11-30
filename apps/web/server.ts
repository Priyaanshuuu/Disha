import { existsSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import next from "next";
import { WebSocket, WebSocketServer } from "ws";
import { type HubSocket } from "./lib/bridge-hub";
import { BRIDGE_WS_PATH } from "./lib/bridge-protocol";
import { getBridgeHub } from "./lib/bridge-runtime";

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
  if (pathname !== BRIDGE_WS_PATH) {
    return;
  }
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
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
