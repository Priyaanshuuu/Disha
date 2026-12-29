import { z } from "zod";
import { FlowCardSchema } from "./flow-card";
import { PlanResultSchema } from "./plan";
import { SnapshotSchema } from "./snapshot";

const dishaSessionId = z.string().min(1);
const turnId = z.string().min(1);
const elementId = z.string().min(1);

export const PageSnapshotRequestSchema = z
  .object({
    method: z.literal("page_snapshot"),
    disha_session_id: dishaSessionId,
    turnId,
    reason: z.string().min(1),
    hint: z.string().optional(),
    section: z.enum(["all","main","nav","dialog","aside","footer","form"]).optional(),
  })
  .strict();

export const PageHighlightRequestSchema = z
  .object({
    method: z.literal("page_highlight"),
    disha_session_id: dishaSessionId,
    turnId,
    id: elementId,
    tooltip: z.string().min(1),
    lang: z.string().min(1),
    durationMs: z.number().int().positive().max(30_000),
  })
  .strict();

export const PageScrollRequestSchema = z
  .object({
    method: z.literal("page_scroll"),
    disha_session_id: dishaSessionId,
    turnId,
    id: elementId,
    block: z.enum(["start", "center", "end", "nearest"]),
  })
  .strict();

export const PageDescribeRequestSchema = z
  .object({
    method: z.literal("page_describe"),
    disha_session_id: dishaSessionId,
    turnId,
    id: elementId,
  })
  .strict();

export const PageClickRequestSchema = z
  .object({
    method: z.literal("page_click"),
    disha_session_id: dishaSessionId,
    turnId,
    id: elementId,
  })
  .strict();

export const PagePlanRequestSchema = z
  .object({
    method: z.literal("page_plan"),
    disha_session_id: dishaSessionId,
    turnId,
    language: z.string().min(1),
    snapshot: SnapshotSchema,
    flowCard: FlowCardSchema.optional(),
    userIntent: z
      .object({
        rawQuery: z.string().min(1).nullable(),
        actionTag: z.string().min(1).nullable().optional(),
      })
      .strict()
      .optional(),
    site: z
      .object({
        name: z.string().min(1),
        match: z.string().min(1),
        knownFlows: z.array(z.string().min(1)).optional(),
      })
      .strict()
      .optional(),
    flow: z.string().min(1).nullable().optional(),
  })
  .strict();

export const PageStateEventSchema = z
  .object({
    method: z.literal("page_state"),
    disha_session_id: dishaSessionId,
    signature: z.string().min(1),
    url: z.string().min(1),
  })
  .strict();

export const BridgeRequestSchema = z.discriminatedUnion("method", [
  PageSnapshotRequestSchema,
  PageHighlightRequestSchema,
  PageScrollRequestSchema,
  PageDescribeRequestSchema,
  PageClickRequestSchema,
  PagePlanRequestSchema,
  PageStateEventSchema,
]);

export type BridgeRequest = z.infer<typeof BridgeRequestSchema>;
export type PageSnapshotRequest = z.infer<typeof PageSnapshotRequestSchema>;
export type PageHighlightRequest = z.infer<typeof PageHighlightRequestSchema>;
export type PageScrollRequest = z.infer<typeof PageScrollRequestSchema>;
export type PageDescribeRequest = z.infer<typeof PageDescribeRequestSchema>;
export type PageClickRequest = z.infer<typeof PageClickRequestSchema>;
export type PageStateEvent = z.infer<typeof PageStateEventSchema>;

const successBase = {
  ok: z.literal(true),
  disha_session_id: dishaSessionId,
  turnId,
};

export const PageSnapshotResponseSchema = z
  .object({
    ...successBase,
    method: z.literal("page_snapshot"),
    snapshot: SnapshotSchema,
  })
  .strict();

export const PageHighlightResponseSchema = z
  .object({
    ...successBase,
    method: z.literal("page_highlight"),
    visible: z.boolean(),
  })
  .strict();

export const PageScrollResponseSchema = z
  .object({
    ...successBase,
    method: z.literal("page_scroll"),
  })
  .strict();

export const PageDescribeResponseSchema = z
  .object({
    ...successBase,
    method: z.literal("page_describe"),
    name: z.string(),
    role: z.string(),
    context: z.string(),
  })
  .strict();

export const PageClickResponseSchema = z
  .object({
    ...successBase,
    method: z.literal("page_click"),
    clicked: z.boolean(),
  })
  .strict();

export const PagePlanResponseSchema = z
  .object({
    ...successBase,
    method: z.literal("page_plan"),
    plan: PlanResultSchema,
  })
  .strict();

export const PageStateResponseSchema = z
  .object({
    ...successBase,
    method: z.literal("page_state"),
  })
  .strict();

export const BridgeErrorResponseSchema = z
  .object({
    ok: z.literal(false),
    method: z.enum([
      "page_snapshot",
      "page_highlight",
      "page_scroll",
      "page_describe",
      "page_click",
      "page_plan",
      "page_state",
    ]),
    disha_session_id: dishaSessionId,
    turnId,
    error: z
      .object({
        code: z.string().min(1),
        message: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export const BridgeResponseSchema = z.union([
  PageSnapshotResponseSchema,
  PageHighlightResponseSchema,
  PageScrollResponseSchema,
  PageDescribeResponseSchema,
  PageClickResponseSchema,
  PagePlanResponseSchema,
  PageStateResponseSchema,
  BridgeErrorResponseSchema,
]);

export type BridgeResponse = z.infer<typeof BridgeResponseSchema>;
