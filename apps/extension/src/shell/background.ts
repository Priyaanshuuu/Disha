import {
  BridgeResponseSchema,
  type BridgeRequest,
  type BridgeResponse,
} from "@disha/shared";
import { createBackendBridgeClient, type BackendBridgeClient, type BackendSocket, type BackendSocketFactory } from "./backend-bridge";
import {
  getChrome,
  sendTabMessage,
  type ChromeApi,
  type ChromePort,
} from "./chrome-api";
import {
  ContentToWorkerSchema,
  PANEL_PORT_NAME,
  PanelToWorkerSchema,
  WorkerToPanelSchema,
  bridgeError,
  type PanelToWorker,
  type WorkerToPanel,
} from "./protocol";

export interface BackgroundController {
  close(): void;
}

export interface BackgroundOptions {
  createBackendSocket?: BackendSocketFactory;
}

/** Production adapter: the MV3 service worker can open a WebSocket. */
function createBrowserWebSocket(url: string): BackendSocket {
  const ws = new WebSocket(url);
  return {
    send(message) {
      ws.send(message);
    },
    close() {
      ws.close();
    },
    onOpen(listener) {
      ws.addEventListener("open", listener);
    },
    onMessage(listener) {
      ws.addEventListener("message", (event) => listener(String(event.data)));
    },
    onClose(listener) {
      ws.addEventListener("close", listener);
    },
    onError(listener) {
      ws.addEventListener("error", listener);
    },
  };
}

const LOCAL_APP = /^http:\/\/(localhost|127\.0\.0\.1):3000\//i;
const MOCK_PORTAL = /^http:\/\/(localhost|127\.0\.0\.1):3000\/mock-portal\//i;

export function startBackground(
  api: ChromeApi = getChrome(),
  options: BackgroundOptions = {},
): BackgroundController {
  let panelPort: ChromePort | null = null;
  let activeTabId: number | null = null;
  let detachPanel: (() => void) | null = null;
  let backendBridge: BackendBridgeClient | null = null;
  let backendOrigin: string | null = null;
  let backendSessionId: string | null = null;

  const configureSidePanel = async (): Promise<void> => {
    if (!api.sidePanel) {
      return;
    }
    await api.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  };

  const postToPanel = (message: WorkerToPanel): void => {
    if (!panelPort) {
      return;
    }
    const parsed = WorkerToPanelSchema.safeParse(message);
    if (parsed.success) {
      panelPort.postMessage(parsed.data);
    }
  };

  const updateContext = async (): Promise<void> => {
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    activeTabId = typeof tab?.id === "number" ? tab.id : null;
    postToPanel({
      type: "panel:context",
      tabId: activeTabId,
      title: tab?.title ?? "",
      url: tab?.url ?? "",
    });
  };

  const ensureContentScript = async (tabId: number): Promise<boolean> => {
    if (!api.scripting) {
      return false;
    }
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    const url =
      tabs.find((tab) => tab.id === tabId)?.url ?? tabs[0]?.url ?? "";
    if (!/^https?:\/\//i.test(url)) {
      return false;
    }
    // The Disha web app itself must not receive the content script (it would
    // cause React hydration mismatches). The local mock portal is allowed.
    if (LOCAL_APP.test(url) && !MOCK_PORTAL.test(url)) {
      return false;
    }
    try {
      await api.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
      });
      return true;
    } catch {
      return false;
    }
  };

  const relayBridge = async (
    request: BridgeRequest,
    requestId: string,
  ): Promise<BridgeResponse> => {
    await updateContext();
    if (activeTabId === null) {
      return bridgeError(
        request,
        "NO_ACTIVE_TAB",
        "No active page is available to inspect.",
      );
    }

    const message = { type: "content:bridge", requestId, request };
    let raw = await sendTabMessage(api, activeTabId, message);
    if (!BridgeResponseSchema.safeParse(raw).success) {
      const injected = await ensureContentScript(activeTabId);
      if (injected) {
        raw = await sendTabMessage(api, activeTabId, message);
      }
    }
    const parsed = BridgeResponseSchema.safeParse(raw);
    return parsed.success
      ? parsed.data
      : bridgeError(
          request,
          "INVALID_CONTENT_RESPONSE",
          "Disha could not read this tab. Open a normal http(s) page or the local mock portal, refresh it, then retry.",
        );
  };

  const connectBackend = (sessionId: string, origin: string): void => {
    backendBridge?.close();
    backendBridge = null;
    backendOrigin = origin;
    backendSessionId = sessionId;
    backendBridge = createBackendBridgeClient({
      origin,
      sessionId,
      createSocket:
        options.createBackendSocket ?? createBrowserWebSocket,
      onHubRequest: async (requestId, request) =>
        relayBridge(request, requestId),
    });
  };

  const cancelPageHighlight = async (
    message: Extract<PanelToWorker, { type: "panel:cancel" }>,
  ): Promise<void> => {
    await updateContext();
    if (activeTabId === null) {
      return;
    }
    await sendTabMessage(api, activeTabId, {
      type: "content:cancel",
      sessionId: message.sessionId,
      ...(message.turnId === undefined ? {} : { turnId: message.turnId }),
      reason: message.reason,
    });
  };

  const handlePanelMessage = async (message: PanelToWorker): Promise<void> => {
    if (message.type === "panel:ready") {
      await updateContext();
      const origin = message.backendOrigin ?? backendOrigin;
      if (origin) {
        connectBackend(message.sessionId, origin);
      }
      return;
    }
    if (message.type === "panel:state") {
      return;
    }
    if (message.type === "panel:cancel") {
      try {
        await cancelPageHighlight(message);
      } catch {
        // Clearing a stale highlight is best-effort.
      }
      return;
    }
    try {
      const response = await relayBridge(message.request, message.requestId);
      postToPanel({
        type: "panel:bridge-response",
        requestId: message.requestId,
        response,
      });
    } catch {
      postToPanel({
        type: "panel:bridge-response",
        requestId: message.requestId,
        response: bridgeError(
          message.request,
          "BRIDGE_FAILED",
          "The page could not be reached.",
        ),
      });
    }
  };

  const onPortMessage = (raw: unknown): void => {
    const parsed = PanelToWorkerSchema.safeParse(raw);
    if (parsed.success) {
      void handlePanelMessage(parsed.data);
    }
  };

  const onConnect = (port: ChromePort): void => {
    if (port.name !== PANEL_PORT_NAME) {
      return;
    }
    detachPanel?.();
    panelPort = port;
    port.onMessage.addListener(onPortMessage);
    const onDisconnect = (): void => {
      backendBridge?.close();
      backendBridge = null;
      backendSessionId = null;
      detachPanel?.();
    };
    port.onDisconnect.addListener(onDisconnect);
    detachPanel = () => {
      port.onMessage.removeListener(onPortMessage);
      port.onDisconnect.removeListener(onDisconnect);
      if (panelPort === port) {
        panelPort = null;
      }
      detachPanel = null;
    };
  };

  const onRuntimeMessage = (raw: unknown): void => {
    const parsed = ContentToWorkerSchema.safeParse(raw);
    if (!parsed.success) {
      return;
    }
    if (parsed.data.type === "content:ready") {
      void updateContext();
      return;
    }
    postToPanel({
      type: "panel:page-state",
      signature: parsed.data.signature,
      url: parsed.data.url,
    });
    if (backendBridge && backendSessionId) {
      backendBridge.sendPageState({
        method: "page_state",
        disha_session_id: backendSessionId,
        signature: parsed.data.signature,
        url: parsed.data.url,
      });
    }
  };

  const onInstalled = (): void => {
    void configureSidePanel().catch(() => undefined);
  };

  void configureSidePanel().catch(() => undefined);
  api.runtime.onInstalled.addListener(onInstalled);
  api.runtime.onConnect.addListener(onConnect);
  api.runtime.onMessage.addListener(onRuntimeMessage);

  return {
    close() {
      backendBridge?.close();
      backendBridge = null;
      backendOrigin = null;
      backendSessionId = null;
      api.runtime.onInstalled.removeListener(onInstalled);
      api.runtime.onConnect.removeListener(onConnect);
      api.runtime.onMessage.removeListener(onRuntimeMessage);
      detachPanel?.();
    },
  };
}
