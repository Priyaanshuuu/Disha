import {
  BridgeResponseSchema,
  PageDescribeRequestSchema,
  PageHighlightRequestSchema,
  PageScrollRequestSchema,
  PageSnapshotRequestSchema,
  PageStateEventSchema,
  type BridgeResponse,
} from "@disha/shared";
import { z } from "zod";

export const BRIDGE_WS_PATH = "/bridge";

export const DishaSessionIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^disha-[A-Za-z0-9_-]+$/, "Expected a Disha session id");

export const RoutedBridgeRequestSchema = z.discriminatedUnion("method", [
  PageSnapshotRequestSchema,
  PageHighlightRequestSchema,
  PageScrollRequestSchema,
  PageDescribeRequestSchema,
  PageStateEventSchema,
]);

export type RoutedBridgeRequest = z.infer<typeof RoutedBridgeRequestSchema>;
export type RoutedBridgeMethod = RoutedBridgeRequest["method"];
export type PageStateEvent = z.infer<typeof PageStateEventSchema>;

export const ClientToHubMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("panel_register"),
      disha_session_id: DishaSessionIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("invoke"),
      requestId: z.string().min(1),
      request: RoutedBridgeRequestSchema,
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

export type ClientToHubMessage = z.infer<typeof ClientToHubMessageSchema>;

export const HubToPanelMessageSchema = z
  .object({
    type: z.literal("bridge_request"),
    requestId: z.string().min(1),
    request: RoutedBridgeRequestSchema,
  })
  .strict();

export const PageStateAckSchema = z
  .object({
    type: z.literal("page_state_ack"),
    disha_session_id: DishaSessionIdSchema,
    ok: z.literal(true),
  })
  .strict();

export const HubToPanelMessage = z.union([
  HubToPanelMessageSchema,
  PageStateAckSchema,
]);

export const HubToCallerMessageSchema = z
  .object({
    type: z.literal("bridge_response"),
    requestId: z.string().min(1),
    response: BridgeResponseSchema,
  })
  .strict();

export type HubToCallerMessage = z.infer<typeof HubToCallerMessageSchema>;

export function requestTurnId(request: RoutedBridgeRequest): string {
  return "turnId" in request ? request.turnId : "state";
}

export function bridgeError(
  request: RoutedBridgeRequest,
  code: string,
  message: string,
): BridgeResponse {
  return {
    ok: false,
    method: request.method,
    disha_session_id: request.disha_session_id,
    turnId: requestTurnId(request),
    error: { code, message },
  };
}
