import {
  ClientToHubMessageSchema,
  HubToCallerMessageSchema,
  HubToPanelMessageSchema,
  PageStateAckSchema,
  bridgeError,
  requestTurnId,
  type PageStateEvent,
  type RoutedBridgeRequest,
} from "./bridge-protocol";

export interface HubSocket {
  send(message: string): void;
  onMessage(handler: (raw: string) => void): void;
  onClose(handler: () => void): void;
  close(): void;
}

export interface BridgeHubOptions {
  requestTimeoutMs?: number;
}

export interface BridgeHub {
  connect(socket: HubSocket): void;
  getPageState(dishaSessionId: string): PageStateEvent | undefined;
  close(): void;
}

interface Client {
  socket: HubSocket;
  sessionId: string | null;
  isPanel: boolean;
}

interface PendingRequest {
  requestId: string;
  caller: Client;
  panel: Client;
  sessionId: string;
  turnId: string;
  seq: number;
  request: RoutedBridgeRequest;
  timer: ReturnType<typeof setTimeout>;
}

export function createBridgeHub(options: BridgeHubOptions = {}): BridgeHub {
  const requestTimeoutMs = options.requestTimeoutMs ?? 3_000;
  const clients = new Set<Client>();
  const panels = new Map<string, Client>();
  const pending = new Map<string, PendingRequest>();
  const latestSeq = new Map<string, number>();
  const pageStates = new Map<string, PageStateEvent>();
  let closed = false;

  const safeSend = (socket: HubSocket, message: unknown): void => {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // A socket that failed mid-send is handled by its close handler.
    }
  };

  const sendToCaller = (
    client: Client,
    message: unknown,
  ): void => {
    const parsed = HubToCallerMessageSchema.safeParse(message);
    if (parsed.success) {
      safeSend(client.socket, parsed.data);
    }
  };

  const sendToPanel = (
    client: Client,
    message: unknown,
  ): void => {
    const parsed = HubToPanelMessageSchema.safeParse(message);
    if (parsed.success) {
      safeSend(client.socket, parsed.data);
    }
  };

  const failPending = (
    entry: PendingRequest,
    code: string,
    message: string,
  ): void => {
    clearTimeout(entry.timer);
    pending.delete(entry.requestId);
    sendToCaller(entry.caller, {
      type: "bridge_response",
      requestId: entry.requestId,
      response: bridgeError(entry.request, code, message),
    });
  };

  const markEarlierTurnsStale = (
    sessionId: string,
    currentSeq: number,
  ): void => {
    for (const entry of [...pending.values()]) {
      if (entry.sessionId === sessionId && entry.seq < currentSeq) {
        failPending(
          entry,
          "STALE_TURN",
          "A newer turn superseded this request.",
        );
      }
    }
  };

  const unregisterPanel = (client: Client): void => {
    if (client.sessionId && panels.get(client.sessionId) === client) {
      panels.delete(client.sessionId);
    }
  };

  const disconnect = (client: Client): void => {
    clients.delete(client);
    unregisterPanel(client);

    for (const entry of [...pending.values()]) {
      if (entry.caller === client) {
        clearTimeout(entry.timer);
        pending.delete(entry.requestId);
      } else if (entry.panel === client) {
        failPending(
          entry,
          "PANEL_DISCONNECTED",
          "The panel disconnected before replying.",
        );
      }
    }
  };

  const handleRegister = (client: Client, sessionId: string): void => {
    unregisterPanel(client);
    const previous = panels.get(sessionId);
    if (previous && previous !== client) {
      previous.isPanel = false;
      previous.sessionId = null;
    }
    panels.set(sessionId, client);
    client.sessionId = sessionId;
    client.isPanel = true;
  };

  const handleInvoke = (
    client: Client,
    message: Extract<
      ReturnType<typeof parseMessage>,
      { type: "invoke" }
    >,
  ): void => {
    const request = message.request;
    const sessionId = request.disha_session_id;
    const panel = panels.get(sessionId);
    if (!panel) {
      sendToCaller(client, {
        type: "bridge_response",
        requestId: message.requestId,
        response: bridgeError(
          request,
          "NO_PANEL",
          "No panel is registered for this session.",
        ),
      });
      return;
    }

    if (pending.has(message.requestId)) {
      sendToCaller(client, {
        type: "bridge_response",
        requestId: message.requestId,
        response: bridgeError(
          request,
          "DUPLICATE_REQUEST",
          "This request id is already in flight.",
        ),
      });
      return;
    }

    const seq = (latestSeq.get(sessionId) ?? 0) + 1;
    latestSeq.set(sessionId, seq);
    markEarlierTurnsStale(sessionId, seq);

    const timer = setTimeout(() => {
      const entry = pending.get(message.requestId);
      if (!entry || entry.seq !== latestSeq.get(sessionId)) {
        return;
      }
      failPending(
        entry,
        "TIMEOUT",
        `The panel did not reply within ${requestTimeoutMs} ms.`,
      );
    }, requestTimeoutMs);

    pending.set(message.requestId, {
      requestId: message.requestId,
      caller: client,
      panel,
      sessionId,
      turnId: requestTurnId(request),
      seq,
      request,
      timer,
    });

    sendToPanel(panel, {
      type: "bridge_request",
      requestId: message.requestId,
      request,
    });
  };

  const handleResponse = (
    client: Client,
    message: Extract<
      ReturnType<typeof parseMessage>,
      { type: "response" }
    >,
  ): void => {
    const entry = pending.get(message.requestId);
    if (!entry || entry.panel !== client) {
      return;
    }
    if (
      message.response.disha_session_id !== entry.sessionId ||
      message.response.turnId !== entry.turnId ||
      message.response.method !== entry.request.method
    ) {
      return;
    }
    if (entry.seq !== latestSeq.get(entry.sessionId)) {
      return;
    }

    clearTimeout(entry.timer);
    pending.delete(entry.requestId);
    sendToCaller(entry.caller, {
      type: "bridge_response",
      requestId: entry.requestId,
      response: message.response,
    });
  };

  const handlePageState = (
    client: Client,
    message: Extract<
      ReturnType<typeof parseMessage>,
      { type: "page_state" }
    >,
  ): void => {
    if (!client.isPanel || client.sessionId !== message.event.disha_session_id) {
      return;
    }
    pageStates.set(message.event.disha_session_id, message.event);
    safeSend(
      client.socket,
      PageStateAckSchema.parse({
        type: "page_state_ack",
        disha_session_id: message.event.disha_session_id,
        ok: true,
      }),
    );
  };

  const handleMessage = (client: Client, raw: string): void => {
    if (closed) {
      return;
    }
    const message = parseMessage(raw);
    if (!message) {
      return;
    }
    switch (message.type) {
      case "panel_register":
        handleRegister(client, message.disha_session_id);
        return;
      case "invoke":
        handleInvoke(client, message);
        return;
      case "response":
        handleResponse(client, message);
        return;
      case "page_state":
        handlePageState(client, message);
    }
  };

  return {
    connect(socket) {
      if (closed) {
        return;
      }
      const client: Client = { socket, sessionId: null, isPanel: false };
      clients.add(client);
      socket.onMessage((raw) => handleMessage(client, raw));
      socket.onClose(() => disconnect(client));
    },

    getPageState(dishaSessionId) {
      return pageStates.get(dishaSessionId);
    },

    close() {
      closed = true;
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
      }
      pending.clear();
      panels.clear();
      clients.clear();
      latestSeq.clear();
      pageStates.clear();
    },
  };
}

function parseMessage(
  raw: string,
): ReturnType<typeof ClientToHubMessageSchema.parse> | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = ClientToHubMessageSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
