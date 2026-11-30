import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TRACE_SCHEMA_VERSION,
  TurnTraceEventSchema,
  normalizeTurnTraceEvent,
  redactTraceDetail,
  type TraceOutcome,
  type TraceStage,
  type TurnTraceEvent,
} from "@disha/shared";
import type { PlanResult } from "@disha/shared";
import type {
  PagePlanApiRequest,
  PlanReason,
} from "../app/api/page-plan/contract";

export type AgentLogSource =
  | "bolna-page-plan"
  | "reasoner-direct"
  | "bolna-session";

export interface AgentLogFlowCard {
  id: string;
  portal: string;
  goal: string;
  stepCount: number;
  crawledAt: string;
  approvedBy: string;
  sourceUrlCount: number;
  sourceHosts: string[];
}

export interface AgentLogSnapshot {
  urlOrigin: string;
  signature: string;
  candidateCount: number;
  truncated: boolean;
}

export interface AgentLogPlan {
  turnId: string;
  targetId: string | null;
  confidence: number;
  notFound: boolean;
  evidence: string;
  sayHi: string;
  sayEn: string;
  sayBn: string | null;
}

export interface AgentLogSession {
  userDataKeys: string[];
  language: string;
  pageUrlOrigin: string | null;
  groundingCardId: string | null;
  groundingPortal: string | null;
  groundingStepCount: number;
}

export interface AgentLogEvent {
  event: "page-plan.request" | "page-plan.response" | "session.mint";
  source: AgentLogSource;
  ts: string;
  dishaSessionId: string;
  turnId: string;
  language: string;
  hint: string;
  snapshot: AgentLogSnapshot | null;
  flowCard: AgentLogFlowCard | null;
  flowCardDrift: string[];
  plan?: AgentLogPlan;
  reason?: PlanReason | "snapshot-unavailable";
  cacheHit?: boolean;
  durationMs?: number;
  session?: AgentLogSession;
}

const LOG_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "logs",
  "agent-events.ndjson",
);
const TRACE_LOG_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "logs",
  "turn-trace.ndjson",
);

const MAX_HINT_CHARS = 300;
const MAX_EVIDENCE_CHARS = 240;
const MAX_HOSTS = 10;

let pendingWrite: Promise<void> = Promise.resolve();
let pendingTraceWrite: Promise<void> = Promise.resolve();

function clip(value: string, max: number): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized;
}

function urlPart(value: string, part: "origin" | "host"): string {
  try {
    return new URL(value)[part];
  } catch {
    return "invalid-url";
  }
}

function buildFlowCard(
  input: PagePlanApiRequest,
): AgentLogFlowCard | null {
  const card = input.flowCard;
  if (!card) {
    return null;
  }
  return {
    id: clip(card.id, 120),
    portal: clip(card.portal, 120),
    goal: clip(card.goal, 240),
    stepCount: card.steps.length,
    crawledAt: clip(card.crawledAt, 40),
    approvedBy: clip(card.approvedBy, 120),
    sourceUrlCount: card.sourceUrls.length,
    sourceHosts: card.sourceUrls
      .slice(0, MAX_HOSTS)
      .map((url) => urlPart(url, "host")),
  };
}

function buildSnapshot(input: PagePlanApiRequest): AgentLogSnapshot {
  return {
    urlOrigin: urlPart(input.snapshot.url, "origin"),
    signature: input.snapshot.signature,
    candidateCount: input.snapshot.candidates.length,
    truncated: input.snapshot.truncated,
  };
}

function buildPlan(plan: PlanResult): AgentLogPlan {
  return {
    turnId: plan.turnId,
    targetId: plan.targetId ?? null,
    confidence: plan.confidence,
    notFound: plan.notFound === true,
    evidence: clip(plan.evidence, MAX_EVIDENCE_CHARS),
    sayHi: clip(plan.sayHi, MAX_EVIDENCE_CHARS),
    sayEn: clip(plan.sayEn, MAX_EVIDENCE_CHARS),
    sayBn: plan.sayBn === undefined ? null : clip(plan.sayBn, MAX_EVIDENCE_CHARS),
  };
}

function baseEvent(
  input: PagePlanApiRequest,
  source: AgentLogSource,
  event: AgentLogEvent["event"],
  flowCardDrift: string[] = [],
): AgentLogEvent {
  return {
    event,
    source,
    ts: new Date().toISOString(),
    dishaSessionId: input.disha_session_id,
    turnId: input.turnId,
    language: input.language,
    hint: clip(input.hint ?? "", MAX_HINT_CHARS),
    snapshot: buildSnapshot(input),
    flowCard: buildFlowCard(input),
    flowCardDrift,
  };
}

export function buildPagePlanRequestLog(
  input: PagePlanApiRequest,
  source: AgentLogSource,
  flowCardDrift: string[] = [],
): AgentLogEvent {
  return baseEvent(input, source, "page-plan.request", flowCardDrift);
}

export function buildPagePlanUnavailableLog(
  input: {
    disha_session_id: string;
    turnId: string;
    language: string;
    hint: string;
  },
  source: AgentLogSource,
  plan: PlanResult,
  durationMs: number,
): AgentLogEvent {
  return {
    event: "page-plan.response",
    source,
    ts: new Date().toISOString(),
    dishaSessionId: input.disha_session_id,
    turnId: input.turnId,
    language: input.language,
    hint: clip(input.hint, MAX_HINT_CHARS),
    snapshot: null,
    flowCard: null,
    plan: buildPlan(plan),
    reason: "snapshot-unavailable",
    cacheHit: false,
    durationMs,
    flowCardDrift: [],
  };
}

export function buildPagePlanResponseLog(
  input: PagePlanApiRequest,
  source: AgentLogSource,
  plan: PlanResult,
  reason: PlanReason | "snapshot-unavailable",
  cacheHit: boolean,
  durationMs: number,
  flowCardDrift: string[] = [],
): AgentLogEvent {
  return {
    ...baseEvent(input, source, "page-plan.response", flowCardDrift),
    plan: buildPlan(plan),
    reason,
    cacheHit,
    durationMs,
  };
}

/** Redacted record of exactly which call-time hints were injected. */
export function buildSessionMintLog(input: {
  dishaSessionId: string;
  userDataKeys: string[];
  language: string;
  pageUrl?: string;
  groundingCardId: string | null;
  groundingPortal: string | null;
  groundingStepCount: number;
}): AgentLogEvent {
  return {
    event: "session.mint",
    source: "bolna-session",
    ts: new Date().toISOString(),
    dishaSessionId: input.dishaSessionId,
    turnId: "call-time",
    language: input.language,
    hint: "",
    snapshot: null,
    flowCard: null,
    flowCardDrift: [],
    session: {
      userDataKeys: input.userDataKeys.slice(0, 20),
      language: input.language,
      pageUrlOrigin:
        input.pageUrl === undefined ? null : urlPart(input.pageUrl, "origin"),
      groundingCardId: input.groundingCardId,
      groundingPortal:
        input.groundingPortal === null
          ? null
          : clip(input.groundingPortal, 120),
      groundingStepCount: input.groundingStepCount,
    },
  };
}

/**
 * Structured, redacted page-plan telemetry. It records the crawl-card metadata
 * and the exact plan text returned to Bolna without logging credentials, raw
 * snapshot text, OTP fields or full source URLs.
 */
export function writeAgentLog(event: AgentLogEvent): void {
  const line = `${JSON.stringify(event)}\n`;
  console.log(`[disha-agent-log] ${line.trimEnd()}`);

  pendingWrite = pendingWrite
    .then(async () => {
      await mkdir(dirname(LOG_FILE), { recursive: true });
      await appendFile(LOG_FILE, line, "utf8");
    })
    .catch(() => {
      // Telemetry must never break a voice turn. The console line above is
      // still available when the filesystem is unavailable.
    });
}

export interface BuildTraceEventInput {
  dishaSessionId: string;
  turnId: string;
  stage: TraceStage;
  outcome: TraceOutcome;
  source: string;
  runId?: string;
  method?: string;
  durationMs?: number;
  confidence?: number;
  firstTry?: boolean;
  cacheHit?: boolean;
  detail?: string;
}

/** Build a redacted per-turn trace event with a server timestamp. */
export function buildTraceEvent(input: BuildTraceEventInput): TurnTraceEvent {
  return TurnTraceEventSchema.parse({
    event: "turn.trace",
    schemaVersion: TRACE_SCHEMA_VERSION,
    ts: new Date().toISOString(),
    disha_session_id: clip(input.dishaSessionId, 128),
    turnId: clip(input.turnId, 128),
    ...(input.runId === undefined ? {} : { runId: clip(input.runId, 128) }),
    stage: input.stage,
    outcome: input.outcome,
    source: clip(input.source, 80),
    ...(input.method === undefined ? {} : { method: clip(input.method, 80) }),
    ...(input.durationMs === undefined
      ? {}
      : { durationMs: Math.max(0, Math.min(600_000, Math.round(input.durationMs))) }),
    ...(input.confidence === undefined ? {} : { confidence: input.confidence }),
    ...(input.firstTry === undefined ? {} : { firstTry: input.firstTry }),
    ...(input.cacheHit === undefined ? {} : { cacheHit: input.cacheHit }),
    ...(input.detail === undefined
      ? {}
      : { detail: redactTraceDetail(input.detail) }),
  });
}

/** Validate and redact a trace event received from the extension. */
export function parseIncomingTraceEvent(input: unknown): TurnTraceEvent | null {
  return normalizeTurnTraceEvent(input);
}

/** Structured, redacted per-turn trace file used by the Step 16 eval report. */
export function writeTraceLog(event: TurnTraceEvent): void {
  const line = `${JSON.stringify(event)}\n`;
  console.log(`[disha-turn-trace] ${line.trimEnd()}`);

  pendingTraceWrite = pendingTraceWrite
    .then(async () => {
      await mkdir(dirname(TRACE_LOG_FILE), { recursive: true });
      await appendFile(TRACE_LOG_FILE, line, "utf8");
    })
    .catch(() => {
      // Trace telemetry must never break a voice turn.
    });
}
