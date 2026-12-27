import { z } from "zod";
import {
  BridgeResponseSchema,
  type BridgeResponse,
  type PageDescribeRequest,
  type PageHighlightRequest,
  type PageScrollRequest,
  type PageSnapshotRequest,
} from "@disha/shared";
import { DishaSessionIdSchema } from "./bridge-protocol";
import { getBridgeHub } from "./bridge-runtime";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
} as const;

const turnIdInput = z.string().max(128).optional();
const elementId = z.string().min(1).max(128);
const PageToolLanguageSchema = z.enum(["hi", "en", "bn"]);
const ScrollBlockSchema = z.enum(["start", "center", "end", "nearest"]);

/**
 * Bolna auto-fills prompt variables but cannot generate a fresh id per turn.
 * A missing, empty or unsubstituted id is therefore resolved server-side so
 * the bridge can still discard stale in-flight work.
 */
export function resolveTurnId(value?: string): string {
  const trimmed = value?.trim();
  if (
    trimmed &&
    !trimmed.includes("%(") &&
    !/^(none|null|undefined)$/i.test(trimmed)
  ) {
    return trimmed;
  }
  const random =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `turn-${Date.now().toString(36)}-${random}`;
}

/** Bolna function payloads use snake_case and never include the bridge method. */
export const PagePlanFunctionRequestSchema = z
  .object({
    disha_session_id: DishaSessionIdSchema,
    turn_id: turnIdInput,
    language: PageToolLanguageSchema,
    hint: z.string().min(1).max(500),
  })
  .strict();

export const PageSnapshotFunctionRequestSchema = z
  .object({
    disha_session_id: DishaSessionIdSchema,
    turn_id: turnIdInput,
    reason: z.string().min(1).max(500),
    hint: z.string().min(1).max(500).optional(),
  })
  .strict();

export const PageHighlightFunctionRequestSchema = z
  .object({
    disha_session_id: DishaSessionIdSchema,
    turn_id: turnIdInput,
    id: elementId,
    tooltip: z.string().min(1).max(200),
    lang: PageToolLanguageSchema,
    duration_ms: z.number().int().positive().max(30_000),
  })
  .strict();

export const PageScrollFunctionRequestSchema = z
  .object({
    disha_session_id: DishaSessionIdSchema,
    turn_id: turnIdInput,
    id: elementId,
    block: ScrollBlockSchema,
  })
  .strict();

export const PageDescribeFunctionRequestSchema = z
  .object({
    disha_session_id: DishaSessionIdSchema,
    turn_id: turnIdInput,
    id: elementId,
  })
  .strict();

type WithOptionalTurnId = { turn_id?: string | undefined };

export function toPageSnapshotRequest(
  body: z.infer<typeof PageSnapshotFunctionRequestSchema>,
  turnId = resolveTurnId(body.turn_id),
): PageSnapshotRequest {
  return {
    method: "page_snapshot",
    disha_session_id: body.disha_session_id,
    turnId,
    reason: body.reason,
    ...(body.hint === undefined ? {} : { hint: body.hint }),
  };
}

export function toPageHighlightRequest(
  body: z.infer<typeof PageHighlightFunctionRequestSchema>,
  turnId = resolveTurnId(body.turn_id),
): PageHighlightRequest {
  return {
    method: "page_highlight",
    disha_session_id: body.disha_session_id,
    turnId,
    id: body.id,
    tooltip: body.tooltip,
    lang: body.lang,
    durationMs: body.duration_ms,
  };
}

export function toPageScrollRequest(
  body: z.infer<typeof PageScrollFunctionRequestSchema>,
  turnId = resolveTurnId(body.turn_id),
): PageScrollRequest {
  return {
    method: "page_scroll",
    disha_session_id: body.disha_session_id,
    turnId,
    id: body.id,
    block: body.block,
  };
}

export function toPageDescribeRequest(
  body: z.infer<typeof PageDescribeFunctionRequestSchema>,
  turnId = resolveTurnId(body.turn_id),
): PageDescribeRequest {
  return {
    method: "page_describe",
    disha_session_id: body.disha_session_id,
    turnId,
    id: body.id,
  };
}

export function errorResponse(message: string, status: number): Response {
  return Response.json(
    { error: message },
    { status, headers: NO_STORE_HEADERS },
  );
}

export async function invokePageTool(
  request:
    | PageSnapshotRequest
    | PageHighlightRequest
    | PageScrollRequest
    | PageDescribeRequest,
): Promise<BridgeResponse> {
  return getBridgeHub().invoke(request);
}

export function bridgeJsonResponse(response: BridgeResponse): Response {
  const parsed = BridgeResponseSchema.safeParse(response);
  if (!parsed.success) {
    return errorResponse("Invalid bridge response", 502);
  }
  return Response.json(parsed.data, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}

export function resolvedTurnId(body: WithOptionalTurnId): string {
  return resolveTurnId(body.turn_id);
}
