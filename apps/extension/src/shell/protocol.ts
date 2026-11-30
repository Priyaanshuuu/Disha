import {
  BridgeRequestSchema,
  BridgeResponseSchema,
  type BridgeRequest,
  type BridgeResponse,
} from "@disha/shared";
import { z } from "zod";

export const PANEL_PORT_NAME = "disha-panel";

export const PanelStateSchema = z.enum([
  "idle",
  "connecting",
  "ringing",
  "listening",
  "thinking",
  "speaking",
  "ended",
  "error",
  "text-only",
]);

export type PanelState = z.infer<typeof PanelStateSchema>;
export type PanelToWorker = z.infer<typeof PanelToWorkerSchema>;
export type WorkerToPanel = z.infer<typeof WorkerToPanelSchema>;

export const PanelToWorkerSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("panel:ready"),
      sessionId: z.string().min(1),
      // Optional so a cached panel build can still start the worker.
      backendOrigin: z.string().min(1).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("panel:state"),
      sessionId: z.string().min(1),
      state: PanelStateSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("panel:bridge"),
      sessionId: z.string().min(1),
      requestId: z.string().min(1),
      request: BridgeRequestSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("panel:cancel"),
      sessionId: z.string().min(1),
      turnId: z.string().min(1).optional(),
      reason: z.string().min(1).max(200),
    })
    .strict(),
]);

export const WorkerToPanelSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("panel:context"),
      tabId: z.number().int().positive().nullable(),
      title: z.string(),
      url: z.string(),
    })
    .strict(),
  z
    .object({
      type: z.literal("panel:bridge-response"),
      requestId: z.string().min(1),
      response: BridgeResponseSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("panel:page-state"),
      signature: z.string().min(1),
      url: z.string(),
    })
    .strict(),
]);

export const WorkerToContentSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("content:bridge"),
      requestId: z.string().min(1),
      request: BridgeRequestSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("content:cancel"),
      sessionId: z.string().min(1),
      turnId: z.string().min(1).optional(),
      reason: z.string().min(1).max(200),
    })
    .strict(),
]);

export const ContentToWorkerSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("content:ready"),
      url: z.string(),
    })
    .strict(),
  z
    .object({
      type: z.literal("content:state"),
      signature: z.string().min(1),
      url: z.string(),
    })
    .strict(),
]);

export function bridgeError(
  request: BridgeRequest,
  code: string,
  message: string,
): BridgeResponse {
  const turnId = "turnId" in request ? request.turnId : "state";
  return {
    ok: false,
    method: request.method,
    disha_session_id: request.disha_session_id,
    turnId,
    error: { code, message },
  };
}

export function createPrefixedId(prefix: string): string {
  const random =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}
