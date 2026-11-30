import {
  BridgeRequestSchema,
  BridgeResponseSchema,
  PageStateEventSchema,
} from "@disha/shared";
import { z } from "zod";

/**
 * The extension is the missing half of the web hub. The Next.js WebSocket
 * server and its Route Handlers share one hub, but a hub request can only be
 * routed to a client that registered a Disha session. These are the wire
 * messages the extension uses to become that client.
 */
export const BACKEND_BRIDGE_PATH = "/bridge";

const sessionId = z.string().min(1).max(128);

export const HubToExtensionMessageSchema = z
  .object({
    type: z.literal("bridge_request"),
    requestId: z.string().min(1),
    request: BridgeRequestSchema,
  })
  .strict();

export const ExtensionToHubMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("panel_register"),
      disha_session_id: sessionId,
    })
    .strict(),
  z
    .object({
      type: z.literal("response"),
      requestId: z.string().min(1),
      response: BridgeResponseSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("page_state"),
      event: PageStateEventSchema,
    })
    .strict(),
]);

export type HubToExtensionMessage = z.infer<typeof HubToExtensionMessageSchema>;
export type ExtensionToHubMessage = z.infer<typeof ExtensionToHubMessageSchema>;

/** Convert the user-editable HTTP(S) backend origin into the hub WebSocket URL. */
export function backendWebSocketUrl(origin: string): string {
  const url = new URL(origin);
  if (url.protocol === "https:") {
    url.protocol = "wss:";
  } else if (url.protocol === "http:") {
    url.protocol = "ws:";
  } else {
    throw new Error("Backend origin must be http or https");
  }
  url.pathname = BACKEND_BRIDGE_PATH;
  url.search = "";
  url.hash = "";
  return url.toString();
}
