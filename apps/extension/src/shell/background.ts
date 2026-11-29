import {
  BridgeResponseSchema,
  type BridgeRequest,
  type BridgeResponse,
} from "@disha/shared";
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

export function startBackground(
  api: ChromeApi = getChrome(),
): BackgroundController {
  let panelPort: ChromePort | null = null;
  let activeTabId: number | null = null;
  let detachPanel: (() => void) | null = null;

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

  const relayBridge = async (
    request: BridgeRequest,
    requestId: string,
  ): Promise<void> => {
    await updateContext();
    if (activeTabId === null) {
      postToPanel({
        type: "panel:bridge-response",
        requestId,
        response: bridgeError(
          request,
          "NO_ACTIVE_TAB",
          "No active page is available to inspect.",
        ),
      });
      return;
    }

    const raw = await sendTabMessage(api, activeTabId, {
      type: "content:bridge",
      requestId,
      request,
    });
    const parsed = BridgeResponseSchema.safeParse(raw);
    const response: BridgeResponse = parsed.success
      ? parsed.data
      : bridgeError(
          request,
          "INVALID_CONTENT_RESPONSE",
          "The page returned an invalid response.",
        );
    postToPanel({ type: "panel:bridge-response", requestId, response });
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
      await relayBridge(message.request, message.requestId);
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
      api.runtime.onInstalled.removeListener(onInstalled);
      api.runtime.onConnect.removeListener(onConnect);
      api.runtime.onMessage.removeListener(onRuntimeMessage);
      detachPanel?.();
    },
  };
}
