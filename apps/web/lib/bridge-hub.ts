import type { BridgeResponse } from "@disha/shared";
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
  invoke(
    request: RoutedBridgeRequest,
    timeoutMs?: number,
  ): Promise<BridgeResponse>;
  getPageState(dishaSessionId: string): PageStateEvent | undefined;
  /** Invalidate every pending turn and reject late replies after a barge-in. */
  cancelSession(dishaSessionId: string): number;
  close(): void;
}

interface Client {
  socket: HubSocket;
  sessionId: string | null;
  isPanel: boolean;
}

type PendingCaller =
  | { kind: "socket"; client: Client }
  | { kind: "internal"; resolve: (response: BridgeResponse) => void };

interface PendingRequest {
  requestId: string;
  caller: PendingCaller;
  panel: Client;
  sessionId: string;
  turnId: string;
  seq: number;
  request: RoutedBridgeRequest;
  timer: ReturnType<typeof setTimeout>;
}

function createRequestId(): string {
  const random =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `http-${random}`;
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

  const sendToCaller = (client: Client, message: unknown): void => {
    const parsed = HubToCallerMessageSchema.safeParse(message);
    if (parsed.success) {
      safeSend(client.socket, parsed.data);
    }
  };

  const sendToPanel = (client: Client, message: unknown): void => {
    const parsed = HubToPanelMessageSchema.safeParse(message);
    if (parsed.success) {
      safeSend(client.socket, parsed.data);
    }
  };

  const respondToCaller = (
    entry: PendingRequest,
    response: BridgeResponse,
  ): void => {
    if (entry.caller.kind === "socket") {
      sendToCaller(entry.caller.client, {
        type: "bridge_response",
        requestId: entry.requestId,
        response,
      });
      return;
    }
    entry.caller.resolve(response);
  };

  const failPending = (
    entry: PendingRequest,
    code: string,
    message: string,
  ): void => {
    clearTimeout(entry.timer);
    pending.delete(entry.requestId);
    respondToCaller(entry, bridgeError(entry.request, code, message));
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

  const cancelSession = (sessionId: string): number => {
    if (closed) {
      return 0;
    }
    // Bump the sequence so any late response is dropped even if its request
    // has already been removed from the pending map.
    latestSeq.set(sessionId, (latestSeq.get(sessionId) ?? 0) + 1);
    let cancelled = 0;
    for (const entry of [...pending.values()]) {
      if (entry.sessionId !== sessionId) {
        continue;
      }
      failPending(
        entry,
        "INTERRUPTED",
        "The caller interrupted; this turn was cancelled.",
      );
      cancelled += 1;
    }
    return cancelled;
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
      if (entry.caller.kind === "socket" && entry.caller.client === client) {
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

  const startPending = (input: {
    request: RoutedBridgeRequest;
    panel: Client;
    caller: PendingCaller;
    timeoutMs: number;
    requestId?: string;
  }): string => {
    let requestId = input.requestId ?? createRequestId();
    while (pending.has(requestId)) {
      requestId = createRequestId();
    }

    const sessionId = input.request.disha_session_id;
    const seq = (latestSeq.get(sessionId) ?? 0) + 1;
    latestSeq.set(sessionId, seq);
    markEarlierTurnsStale(sessionId, seq);

    const timer = setTimeout(() => {
      const entry = pending.get(requestId);
      if (!entry || entry.seq !== latestSeq.get(sessionId)) {
        return;
      }
      failPending(
        entry,
        "TIMEOUT",
        `The panel did not reply within ${input.timeoutMs} ms.`,
      );
    }, input.timeoutMs);

    pending.set(requestId, {
      requestId,
      caller: input.caller,
      panel: input.panel,
      sessionId,
      turnId: requestTurnId(input.request),
      seq,
      request: input.request,
      timer,
    });

    sendToPanel(input.panel, {
      type: "bridge_request",
      requestId,
      request: input.request,
    });
    return requestId;
  };

  const handleInvoke = (
    client: Client,
    message: Extract<
      ReturnType<typeof parseMessage>,
      { type: "invoke" }
    >,
  ): void => {
    const request = message.request;
    const panel = panels.get(request.disha_session_id);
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

    startPending({
      request,
      panel,
      caller: { kind: "socket", client },
      timeoutMs: requestTimeoutMs,
      requestId: message.requestId,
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
    respondToCaller(entry, message.response);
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

    invoke(request, timeoutMs = requestTimeoutMs) {
      if (closed) {
        return Promise.resolve(
          bridgeError(request, "HUB_CLOSED", "The bridge hub is closed."),
        );
      }
      const panel = panels.get(request.disha_session_id);
      if (!panel) {
        return Promise.resolve(
          bridgeError(
            request,
            "NO_PANEL",
            "No panel is registered for this session.",
          ),
        );
      }
      return new Promise<BridgeResponse>((resolve) => {
        startPending({
          request,
          panel,
          caller: { kind: "internal", resolve },
          timeoutMs,
        });
      });
    },

    getPageState(dishaSessionId) {
      return pageStates.get(dishaSessionId);
    },

    cancelSession,

    close() {
      closed = true;
      for (const entry of [...pending.values()]) {
        failPending(entry, "HUB_CLOSED", "The bridge hub was closed.");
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
