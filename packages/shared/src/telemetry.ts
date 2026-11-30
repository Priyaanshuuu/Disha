import { z } from "zod";

export const TRACE_SCHEMA_VERSION = 1;

export const TraceStageSchema = z.enum([
  "call",
  "stt",
  "ack",
  "bridge",
  "reasoner",
  "tts",
  "tool",
  "answer",
  "interrupt",
  "state",
  "fallback",
]);
export type TraceStage = z.infer<typeof TraceStageSchema>;

export const TraceOutcomeSchema = z.enum([
  "start",
  "success",
  "failure",
  "unavailable",
  "info",
]);
export type TraceOutcome = z.infer<typeof TraceOutcomeSchema>;

/**
 * A privacy-preserving per-turn trace event. It deliberately has no transcript,
 * no full URL, no title, no DOM text, no form values and no document numbers.
 */
export const TurnTraceEventSchema = z
  .object({
    schemaVersion: z.literal(TRACE_SCHEMA_VERSION),
    event: z.literal("turn.trace"),
    ts: z.string().datetime(),
    disha_session_id: z.string().min(1).max(128),
    turnId: z.string().min(1).max(128),
    runId: z.string().max(128).optional(),
    stage: TraceStageSchema,
    outcome: TraceOutcomeSchema,
    source: z.string().min(1).max(80),
    method: z.string().max(80).optional(),
    durationMs: z.number().finite().min(0).max(600_000).optional(),
    confidence: z.number().min(0).max(1).optional(),
    firstTry: z.boolean().optional(),
    cacheHit: z.boolean().optional(),
    detail: z.string().max(240).optional(),
  })
  .strict();

export type TurnTraceEvent = z.infer<typeof TurnTraceEventSchema>;

const SENSITIVE_PATTERNS = [
  /https?:\/\/\S+/gi,
  /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/gi,
  /\b\d{6,}\b/g,
];

export function redactTraceDetail(value: string): string {
  let output = value.replace(/\s+/g, " ").trim().slice(0, 240);
  for (const pattern of SENSITIVE_PATTERNS) {
    output = output.replace(pattern, "[redacted]");
  }
  return output.slice(0, 240);
}

/** Validate and normalise an untrusted trace event without throwing. */
export function normalizeTurnTraceEvent(input: unknown): TurnTraceEvent | null {
  const parsed = TurnTraceEventSchema.safeParse(input);
  if (!parsed.success) {
    return null;
  }
  return {
    ...parsed.data,
    detail:
      parsed.data.detail === undefined
        ? undefined
        : redactTraceDetail(parsed.data.detail),
  };
}

/** Nearest-rank percentile. Returns null for an empty sample. */
export function percentile(values: number[], fraction: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const bounded = Math.min(1, Math.max(0, fraction));
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(bounded * sorted.length));
  return sorted[rank - 1] ?? null;
}

export const SLO_TARGETS = {
  ackP50Ms: 300,
  answerP50Ms: 1400,
  answerP95Ms: 2500,
  bridgeP95Ms: 600,
  bargeInSuccessRate: 0.8,
  firstTryRate: 0.9,
  flowCompletionRate: 0.9,
  sensitiveValueHits: 0,
} as const;

export interface SloSummary {
  runCount: number;
  ackP50Ms: number | null;
  answerP50Ms: number | null;
  answerP95Ms: number | null;
  bridgeP95Ms: number | null;
  bargeInSuccessRate: number | null;
  firstTryRate: number | null;
  sensitiveValueHits: number;
}

function durationsForStage(
  events: TurnTraceEvent[],
  stage: TraceStage,
  outcome?: TraceOutcome,
): number[] {
  return events
    .filter(
      (event) =>
        event.stage === stage &&
        (outcome === undefined || event.outcome === outcome) &&
        typeof event.durationMs === "number",
    )
    .map((event) => event.durationMs as number);
}

export function summarizeTurnTraces(events: TurnTraceEvent[]): SloSummary {
  const interruptEvents = events.filter((event) => event.stage === "interrupt");
  const successfulInterrupts = interruptEvents.filter(
    (event) =>
      event.outcome === "success" &&
      (typeof event.durationMs !== "number" || event.durationMs < 1000),
  );
  // Element-finding happens in the reasoner; page tools use the same flag for
  // one-shot success. Bridge snapshot success is deliberately excluded.
  const firstTryEvents = events.filter(
    (event) =>
      (event.stage === "reasoner" || event.stage === "tool") &&
      typeof event.firstTry === "boolean",
  );
  const successfulFirstTry = firstTryEvents.filter(
    (event) => event.firstTry === true,
  );

  const turnIds = new Set(events.map((event) => event.turnId));

  return {
    runCount: turnIds.size,
    ackP50Ms: percentile(durationsForStage(events, "ack"), 0.5),
    answerP50Ms: percentile(durationsForStage(events, "answer"), 0.5),
    answerP95Ms: percentile(durationsForStage(events, "answer"), 0.95),
    bridgeP95Ms: percentile(durationsForStage(events, "bridge"), 0.95),
    bargeInSuccessRate:
      interruptEvents.length === 0
        ? null
        : successfulInterrupts.length / interruptEvents.length,
    firstTryRate:
      firstTryEvents.length === 0
        ? null
        : successfulFirstTry.length / firstTryEvents.length,
    sensitiveValueHits: events.reduce((count, event) => {
      if (event.detail === undefined) {
        return count;
      }
      return SENSITIVE_PATTERNS.some((pattern) => {
        pattern.lastIndex = 0;
        return pattern.test(event.detail as string);
      })
        ? count + 1
        : count;
    }, 0),
  };
}

export function meetsSlo(summary: SloSummary): Record<string, boolean | null> {
  return {
    ackP50:
      summary.ackP50Ms === null ? null : summary.ackP50Ms < SLO_TARGETS.ackP50Ms,
    answerP50:
      summary.answerP50Ms === null
        ? null
        : summary.answerP50Ms <= SLO_TARGETS.answerP50Ms,
    answerP95:
      summary.answerP95Ms === null
        ? null
        : summary.answerP95Ms <= SLO_TARGETS.answerP95Ms,
    bridgeP95:
      summary.bridgeP95Ms === null
        ? null
        : summary.bridgeP95Ms < SLO_TARGETS.bridgeP95Ms,
    bargeInSuccess:
      summary.bargeInSuccessRate === null
        ? null
        : summary.bargeInSuccessRate >= SLO_TARGETS.bargeInSuccessRate,
    firstTryElement:
      summary.firstTryRate === null
        ? null
        : summary.firstTryRate >= SLO_TARGETS.firstTryRate,
    sensitiveValues: summary.sensitiveValueHits === 0,
  };
}
