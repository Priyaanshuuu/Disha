import type { BridgeRequest, BridgeResponse, PageStateEvent } from "@disha/shared";
import {
  ExtensionToHubMessageSchema,
  HubToExtensionMessageSchema,
  backendWebSocketUrl,
} from "./backend-protocol";
import { bridgeError } from "./protocol";

export interface BackendSocket {
  send(message: string): void;
  close(): void;
  onOpen(listener: () => void): void;
  onMessage(listener: (raw: string) => void): void;
  onClose(listener: () => void): void;
  onError(listener: () => void): void;
}

export type BackendSocketFactory = (url: string) => BackendSocket;
export type BackendBridgeStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

export interface BackendBridgeClientOptions {
  origin: string;
  sessionId: string;
  createSocket: BackendSocketFactory;
  onHubRequest: (
    requestId: string,
    request: BridgeRequest,
  ) => Promise<BridgeResponse>;
  onStatus?: (status: BackendBridgeStatus) => void;
}

export interface BackendBridgeClient {
  sendPageState(event: PageStateEvent): void;
  close(): void;
}

/**
 * Registers the extension as the panel for a Disha session and answers hub
 * requests using the same content-script relay that the Inspect button uses.
 * The hosted Bolna tools call the Next.js hub; without this client there is no
 * registered panel and every page tool degrades to "not found".
 */
export function createBackendBridgeClient(
  options: BackendBridgeClientOptions,
): BackendBridgeClient {
  let socket: BackendSocket | null = null;
  let disposed = false;
  let url: string;

  const status = (next: BackendBridgeStatus): void => {
    options.onStatus?.(next);
  };

  const send = (message: unknown): void => {
    if (disposed || !socket) {
      return;
    }
    const parsed = ExtensionToHubMessageSchema.safeParse(message);
    if (!parsed.success) {
      return;
    }
    try {
      socket.send(JSON.stringify(parsed.data));
    } catch {
      status("error");
    }
  };

  try {
    url = backendWebSocketUrl(options.origin);
  } catch {
    status("error");
    return {
      sendPageState: () => undefined,
      close: () => undefined,
    };
  }

  const connect = (): void => {
    if (disposed) {
      return;
    }
    socket?.close();
    socket = null;
    status("connecting");
    try {
      const next = options.createSocket(url);
      socket = next;
      next.onOpen(() => {
        if (disposed || socket !== next) {
          return;
        }
        status("connected");
        send({
          type: "panel_register",
          disha_session_id: options.sessionId,
        });
      });
      next.onMessage((raw) => {
        if (disposed || socket !== next) {
          return;
        }
        let decoded: unknown;
        try {
          decoded = JSON.parse(raw);
        } catch {
          return;
        }
        const parsed = HubToExtensionMessageSchema.safeParse(decoded);
        if (!parsed.success) {
          return;
        }
        const { requestId, request } = parsed.data;
        void options
          .onHubRequest(requestId, request)
          .then((response) => {
            send({ type: "response", requestId, response });
          })
          .catch(() => {
            send({
              type: "response",
              requestId,
              response: bridgeError(
                request,
                "BRIDGE_FAILED",
                "The page could not be reached.",
              ),
            });
          });
      });
      next.onClose(() => {
        if (socket !== next) {
          return;
        }
        socket = null;
        if (!disposed) {
          status("disconnected");
        }
      });
      next.onError(() => {
        if (socket === next && !disposed) {
          status("error");
        }
      });
    } catch {
      status("error");
    }
  };

  connect();

  return {
    sendPageState(event) {
      send({ type: "page_state", event });
    },
    close() {
      disposed = true;
      socket?.close();
      socket = null;
    },
  };
}
