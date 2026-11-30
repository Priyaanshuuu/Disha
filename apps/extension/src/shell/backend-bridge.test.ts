import type { BridgeResponse } from "@disha/shared";
import { describe, expect, it, vi } from "vitest";
import { createBackendBridgeClient, type BackendSocket } from "./backend-bridge";

function createEvent<A extends unknown[]>() {
  type Listener = (...args: A) => void;
  const listeners = new Set<Listener>();
  return {
    addListener(listener: Listener) {
      listeners.add(listener);
    },
    emit(...args: A) {
      for (const listener of Array.from(listeners)) {
        listener(...args);
      }
    },
  };
}

function createSocket() {
  const sent: string[] = [];
  const open = createEvent<[]>();
  const message = createEvent<[string]>();
  const close = createEvent<[]>();
  const error = createEvent<[]>();
  const closeSpy = vi.fn();
  const socket: BackendSocket = {
    send(value) {
      sent.push(value);
    },
    close: closeSpy,
    onOpen: open.addListener,
    onMessage: message.addListener,
    onClose: close.addListener,
    onError: error.addListener,
  };
  return { socket, sent, open, message, close, error, closeSpy };
}

const snapshotResponse: BridgeResponse = {
  ok: true,
  method: "page_snapshot",
  disha_session_id: "disha-1",
  turnId: "turn-1",
  snapshot: {
    url: "https://example.gov.in/",
    title: "Example",
    ts: 1,
    signature: "sig-1",
    candidates: [],
    text: "",
    truncated: false,
  },
};

describe("createBackendBridgeClient", () => {
  it("connects to the hub and registers the Disha session on open", async () => {
    const fake = createSocket();
    const urls: string[] = [];
    createBackendBridgeClient({
      origin: "http://localhost:3000",
      sessionId: "disha-1",
      createSocket(url) {
        urls.push(url);
        return fake.socket;
      },
      onHubRequest: vi.fn(async () => snapshotResponse),
    });
    await Promise.resolve();
    fake.open.emit();

    expect(urls).toEqual(["ws://localhost:3000/bridge"]);
    expect(JSON.parse(fake.sent[0] ?? "{}")).toEqual({
      type: "panel_register",
      disha_session_id: "disha-1",
    });
  });

  it("answers a hub request with the content-script response", async () => {
    const fake = createSocket();
    const onHubRequest = vi.fn(async () => snapshotResponse);
    createBackendBridgeClient({
      origin: "https://api.disha.test",
      sessionId: "disha-1",
      createSocket: () => fake.socket,
      onHubRequest,
    });
    await Promise.resolve();
    fake.open.emit();
    fake.message.emit(
      JSON.stringify({
        type: "bridge_request",
        requestId: "http-1",
        request: {
          method: "page_snapshot",
          disha_session_id: "disha-1",
          turnId: "turn-1",
          reason: "Look at the page",
        },
      }),
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(onHubRequest).toHaveBeenCalledWith("http-1", {
      method: "page_snapshot",
      disha_session_id: "disha-1",
      turnId: "turn-1",
      reason: "Look at the page",
    });
    expect(JSON.parse(fake.sent[1] ?? "{}")).toEqual({
      type: "response",
      requestId: "http-1",
      response: snapshotResponse,
    });
  });

  it("closes the socket on dispose", async () => {
    const fake = createSocket();
    const client = createBackendBridgeClient({
      origin: "http://localhost:3000",
      sessionId: "disha-1",
      createSocket: () => fake.socket,
      onHubRequest: vi.fn(async () => snapshotResponse),
    });
    await Promise.resolve();
    client.close();
    expect(fake.closeSpy).toHaveBeenCalledTimes(1);
  });
});
