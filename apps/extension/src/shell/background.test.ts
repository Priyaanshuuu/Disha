import { redactedSnapshotFixture } from "@disha/shared";
import { describe, expect, it, vi } from "vitest";
import { startBackground } from "./background";
import type {
  ChromeApi,
  ChromeMessageSender,
  ChromePort,
} from "./chrome-api";
import { PANEL_PORT_NAME } from "./protocol";

function createEvent<A extends unknown[]>() {
  type Listener = (...args: A) => void;
  const listeners = new Set<Listener>();
  return {
    addListener(listener: Listener) {
      listeners.add(listener);
    },
    removeListener(listener: Listener) {
      listeners.delete(listener);
    },
    emit(...args: A) {
      for (const listener of Array.from(listeners)) {
        listener(...args);
      }
    },
  };
}

function createPort(name: string) {
  const posted: unknown[] = [];
  const onMessage = createEvent<[unknown]>();
  const onDisconnect = createEvent<[]>();
  const port: ChromePort = {
    name,
    postMessage(message) {
      posted.push(message);
    },
    disconnect() {
      onDisconnect.emit();
    },
    onMessage: {
      addListener: onMessage.addListener,
      removeListener: onMessage.removeListener,
    },
    onDisconnect: {
      addListener: onDisconnect.addListener,
      removeListener: onDisconnect.removeListener,
    },
  };
  return { port, posted, emit: onMessage.emit };
}

function createApi(tabReply: unknown) {
  const onConnect = createEvent<[ChromePort]>();
  const onMessage = createEvent<
    [unknown, ChromeMessageSender, (response?: unknown) => void]
  >();
  const onInstalled = createEvent<[]>();
  const tabMessages: Array<{ tabId: number; message: unknown }> = [];
  const setPanelBehavior = vi.fn(async () => undefined);

  const api: ChromeApi = {
    runtime: {
      id: "disha-test-extension",
      connect: () => {
        throw new Error("not used");
      },
      sendMessage: () => undefined,
      onConnect: {
        addListener: onConnect.addListener,
        removeListener: onConnect.removeListener,
      },
      onMessage: {
        addListener: onMessage.addListener,
        removeListener: onMessage.removeListener,
      },
      onInstalled: {
        addListener: onInstalled.addListener,
        removeListener: onInstalled.removeListener,
      },
    },
    sidePanel: { setPanelBehavior },
    tabs: {
      query: async () => [
        { id: 7, title: "Mock portal", url: "https://example.gov.in/status" },
      ],
      sendMessage: (tabId, message, callback) => {
        tabMessages.push({ tabId, message });
        callback?.(tabReply);
      },
    },
    scripting: {
      executeScript: vi.fn(async () => undefined),
    },
  };

  return {
    api,
    onConnect,
    onMessage,
    onInstalled,
    tabMessages,
    setPanelBehavior,
  };
}

const flush = async (): Promise<void> => {
  for (let index = 0; index < 8; index += 1) {
    await Promise.resolve();
  }
};

describe("startBackground", () => {
  it("opens the side panel from the action click", () => {
    const harness = createApi(null);
    const controller = startBackground(harness.api);
    expect(harness.setPanelBehavior).toHaveBeenCalledWith({
      openPanelOnActionClick: true,
    });
    controller.close();
  });

  it("posts page context when the panel is ready", async () => {
    const harness = createApi(null);
    const controller = startBackground(harness.api);
    const panel = createPort(PANEL_PORT_NAME);
    harness.onConnect.emit(panel.port);
    panel.emit({ type: "panel:ready", sessionId: "disha-1" });
    await flush();

    expect(panel.posted).toEqual([
      {
        type: "panel:context",
        tabId: 7,
        title: "Mock portal",
        url: "https://example.gov.in/status",
      },
    ]);
    controller.close();
  });

  it("relays a validated page response back to the panel", async () => {
    const response = {
      ok: true,
      method: "page_snapshot",
      disha_session_id: "disha-1",
      turnId: "turn-1",
      snapshot: redactedSnapshotFixture,
    };
    const harness = createApi(response);
    const controller = startBackground(harness.api);
    const panel = createPort(PANEL_PORT_NAME);
    harness.onConnect.emit(panel.port);
    panel.emit({
      type: "panel:bridge",
      sessionId: "disha-1",
      requestId: "req-1",
      request: {
        method: "page_snapshot",
        disha_session_id: "disha-1",
        turnId: "turn-1",
        reason: "Preview the page",
      },
    });
    await flush();

    expect(harness.tabMessages).toEqual([
      {
        tabId: 7,
        message: {
          type: "content:bridge",
          requestId: "req-1",
          request: {
            method: "page_snapshot",
            disha_session_id: "disha-1",
            turnId: "turn-1",
            reason: "Preview the page",
          },
        },
      },
    ]);
    expect(panel.posted).toContainEqual({
      type: "panel:bridge-response",
      requestId: "req-1",
      response,
    });
    controller.close();
  });

  it("sends an interruption cancel to the active page", async () => {
    const harness = createApi(null);
    const controller = startBackground(harness.api);
    const panel = createPort(PANEL_PORT_NAME);
    harness.onConnect.emit(panel.port);
    panel.emit({
      type: "panel:cancel",
      sessionId: "disha-1",
      turnId: "turn-4",
      reason: "Caller interrupted",
    });
    await flush();

    expect(harness.tabMessages).toEqual([
      {
        tabId: 7,
        message: {
          type: "content:cancel",
          sessionId: "disha-1",
          turnId: "turn-4",
          reason: "Caller interrupted",
        },
      },
    ]);
    controller.close();
  });

  it("turns an invalid content response into a structured error", async () => {
    const harness = createApi({ unexpected: true });
    const controller = startBackground(harness.api);
    const panel = createPort(PANEL_PORT_NAME);
    harness.onConnect.emit(panel.port);
    panel.emit({
      type: "panel:bridge",
      sessionId: "disha-1",
      requestId: "req-2",
      request: {
        method: "page_scroll",
        disha_session_id: "disha-1",
        turnId: "turn-2",
        id: "el-3",
        block: "center",
      },
    });
    await flush();

    const bridgeMessage = panel.posted.find(
      (message) =>
        typeof message === "object" &&
        message !== null &&
        "type" in message &&
        message.type === "panel:bridge-response",
    ) as { response: { ok: boolean; error: { code: string } } };
    expect(bridgeMessage.response.ok).toBe(false);
    expect(bridgeMessage.response.error.code).toBe("INVALID_CONTENT_RESPONSE");
    controller.close();
  });

  it("registers the panel with the backend hub and answers a hub request", async () => {
    const response = {
      ok: true,
      method: "page_snapshot",
      disha_session_id: "disha-1",
      turnId: "turn-1",
      snapshot: redactedSnapshotFixture,
    };
    const harness = createApi(response);
    const sent: string[] = [];
    const open = createEvent<[]>();
    const message = createEvent<[string]>();
    const socket = {
      send: (value: string) => sent.push(value),
      close: () => undefined,
      onOpen: open.addListener,
      onMessage: message.addListener,
      onClose: createEvent<[]>().addListener,
      onError: createEvent<[]>().addListener,
    };
    const controller = startBackground(harness.api, {
      createBackendSocket: () => socket,
    });
    const panel = createPort(PANEL_PORT_NAME);
    harness.onConnect.emit(panel.port);
    panel.emit({
      type: "panel:ready",
      sessionId: "disha-1",
      backendOrigin: "http://localhost:3000",
    });
    await flush();
    open.emit();
    await flush();

    expect(JSON.parse(sent[0] ?? "{}")).toEqual({
      type: "panel_register",
      disha_session_id: "disha-1",
    });

    message.emit(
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
    await flush();
    await flush();

    expect(JSON.parse(sent[1] ?? "{}")).toEqual({
      type: "response",
      requestId: "http-1",
      response,
    });
    controller.close();
  });

  it("injects the content script once when the active page does not answer", async () => {
    const response = {
      ok: true,
      method: "page_snapshot",
      disha_session_id: "disha-1",
      turnId: "turn-1",
      snapshot: redactedSnapshotFixture,
    };
    const harness = createApi(null);
    let attempts = 0;
    harness.api.tabs.sendMessage = (_tabId, _message, callback) => {
      attempts += 1;
      callback?.(attempts === 1 ? null : response);
    };
    const controller = startBackground(harness.api);
    const panel = createPort(PANEL_PORT_NAME);
    harness.onConnect.emit(panel.port);
    panel.emit({
      type: "panel:bridge",
      sessionId: "disha-1",
      requestId: "req-inject",
      request: {
        method: "page_snapshot",
        disha_session_id: "disha-1",
        turnId: "turn-1",
        reason: "Inspect the active page from the side panel",
      },
    });
    await flush();

    expect(harness.api.scripting?.executeScript).toHaveBeenCalledWith({
      target: { tabId: 7 },
      files: ["content.js"],
    });
    expect(panel.posted).toContainEqual({
      type: "panel:bridge-response",
      requestId: "req-inject",
      response,
    });
    controller.close();
  });
});
