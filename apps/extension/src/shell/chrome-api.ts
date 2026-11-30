export interface ChromePort {
  readonly name: string;
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: {
    addListener(listener: (message: unknown) => void): void;
    removeListener(listener: (message: unknown) => void): void;
  };
  onDisconnect: {
    addListener(listener: () => void): void;
    removeListener(listener: () => void): void;
  };
}

export interface ChromeMessageSender {
  readonly id?: string;
  readonly tab?: { readonly id?: number };
}

export interface ChromeTab {
  readonly id?: number;
  readonly title?: string;
  readonly url?: string;
}

export interface ChromeApi {
  readonly runtime: {
    readonly id?: string;
    readonly lastError?: { readonly message?: string };
    connect(connectInfo: { name: string }): ChromePort;
    sendMessage(
      message: unknown,
      callback?: (response?: unknown) => void,
    ): void;
    onConnect: {
      addListener(listener: (port: ChromePort) => void): void;
      removeListener(listener: (port: ChromePort) => void): void;
    };
    onMessage: {
      addListener(
        listener: (
          message: unknown,
          sender: ChromeMessageSender,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void;
      removeListener(
        listener: (
          message: unknown,
          sender: ChromeMessageSender,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void;
    };
    onInstalled: {
      addListener(listener: () => void): void;
      removeListener(listener: () => void): void;
    };
  };
  readonly sidePanel?: {
    setPanelBehavior(options: {
      openPanelOnActionClick: boolean;
    }): Promise<void>;
  };
  readonly tabs: {
    query(queryInfo: {
      active?: boolean;
      currentWindow?: boolean;
    }): Promise<ChromeTab[]>;
    sendMessage(
      tabId: number,
      message: unknown,
      callback?: (response?: unknown) => void,
    ): void;
  };
  readonly scripting?: {
    executeScript(injection: {
      target: { tabId: number };
      files: string[];
    }): Promise<unknown>;
  };
}

type GlobalWithChrome = typeof globalThis & { chrome?: ChromeApi };

export function getChrome(): ChromeApi {
  const api = (globalThis as GlobalWithChrome).chrome;
  if (!api) {
    throw new Error("Chrome extension APIs are unavailable");
  }
  return api;
}

export function sendRuntimeMessage(
  api: ChromeApi,
  message: unknown,
): Promise<unknown> {
  return new Promise((resolve) => {
    try {
      api.runtime.sendMessage(message, (response) => {
        resolve(api.runtime.lastError ? null : (response ?? null));
      });
    } catch {
      resolve(null);
    }
  });
}

export function sendTabMessage(
  api: ChromeApi,
  tabId: number,
  message: unknown,
): Promise<unknown> {
  return new Promise((resolve) => {
    try {
      api.tabs.sendMessage(tabId, message, (response) => {
        resolve(api.runtime.lastError ? null : (response ?? null));
      });
    } catch {
      resolve(null);
    }
  });
}
