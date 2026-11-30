import {
  TRACE_SCHEMA_VERSION,
  TurnTraceEventSchema,
  redactTraceDetail,
  type TraceOutcome,
  type TraceStage,
  type TurnTraceEvent,
} from "@disha/shared";
import { createPrefixedId } from "./protocol";

export interface CreateTraceEventInput {
  sessionId: string;
  stage: TraceStage;
  outcome: TraceOutcome;
  source: string;
  detail?: string;
  turnId?: string;
  runId?: string;
  method?: string;
  durationMs?: number;
  confidence?: number;
  firstTry?: boolean;
  cacheHit?: boolean;
}

/** Build a redacted client trace event. No transcript or page text is accepted. */
export function createTraceEvent(input: CreateTraceEventInput): TurnTraceEvent {
  return TurnTraceEventSchema.parse({
    event: "turn.trace",
    schemaVersion: TRACE_SCHEMA_VERSION,
    ts: new Date().toISOString(),
    disha_session_id: input.sessionId,
    turnId: input.turnId ?? "call-time",
    ...(input.runId === undefined ? {} : { runId: input.runId }),
    stage: input.stage,
    outcome: input.outcome,
    source: input.source,
    ...(input.method === undefined ? {} : { method: input.method }),
    ...(input.durationMs === undefined
      ? {}
      : { durationMs: Math.max(0, Math.round(input.durationMs)) }),
    ...(input.confidence === undefined ? {} : { confidence: input.confidence }),
    ...(input.firstTry === undefined ? {} : { firstTry: input.firstTry }),
    ...(input.cacheHit === undefined ? {} : { cacheHit: input.cacheHit }),
    ...(input.detail === undefined
      ? {}
      : { detail: redactTraceDetail(input.detail) }),
  });
}

export interface TraceSink {
  emit(input: CreateTraceEventInput): TurnTraceEvent;
}

export function createTraceSink(origin: string, fetchImpl: typeof fetch = fetch): TraceSink {
  const endpoint = `${origin.replace(/\/+$/, "")}/api/trace`;
  return {
    emit(input) {
      const event = createTraceEvent(input);
      void fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(event),
        cache: "no-store",
      }).catch(() => undefined);
      return event;
    },
  };
}

export function nextClientTurnId(): string {
  return createPrefixedId("turn");
}
