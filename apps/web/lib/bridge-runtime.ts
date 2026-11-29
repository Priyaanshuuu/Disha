import { createBridgeHub, type BridgeHub, type BridgeHubOptions } from "./bridge-hub";

const GLOBAL_KEY = "__dishaBridgeHub";

type GlobalWithBridgeHub = typeof globalThis & {
  [GLOBAL_KEY]?: BridgeHub;
};

/**
 * Route Handlers and the custom WebSocket server must share one hub instance.
 * The global slot also survives dev HMR module reloads.
 */
export function getBridgeHub(): BridgeHub {
  const global = globalThis as GlobalWithBridgeHub;
  if (!global[GLOBAL_KEY]) {
    global[GLOBAL_KEY] = createBridgeHub({ requestTimeoutMs: 3_000 });
  }
  return global[GLOBAL_KEY];
}

export function resetBridgeHubForTests(options?: BridgeHubOptions): BridgeHub {
  const global = globalThis as GlobalWithBridgeHub;
  global[GLOBAL_KEY]?.close();
  global[GLOBAL_KEY] = createBridgeHub(options);
  return global[GLOBAL_KEY];
}
