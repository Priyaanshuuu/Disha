import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { PlanResult } from "@disha/shared";
import type {
  PagePlanApiRequest,
  PlanReason,
} from "../app/api/page-plan/contract";

export type AgentLogSource = "bolna-page-plan" | "reasoner-direct";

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

export interface AgentLogEvent {
  event: "page-plan.request" | "page-plan.response";
  source: AgentLogSource;
  ts: string;
  dishaSessionId: string;
  turnId: string;
  language: string;
  hint: string;
  snapshot: AgentLogSnapshot | null;
  flowCard: AgentLogFlowCard | null;
  plan?: AgentLogPlan;
  reason?: PlanReason | "snapshot-unavailable";
  cacheHit?: boolean;
  durationMs?: number;
}

const LOG_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "logs",
  "agent-events.ndjson",
);

const MAX_HINT_CHARS = 300;
const MAX_EVIDENCE_CHARS = 240;
const MAX_HOSTS = 10;

let pendingWrite: Promise<void> = Promise.resolve();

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
  };
}

export function buildPagePlanRequestLog(
  input: PagePlanApiRequest,
  source: AgentLogSource,
): AgentLogEvent {
  return baseEvent(input, source, "page-plan.request");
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
  };
}

export function buildPagePlanResponseLog(
  input: PagePlanApiRequest,
  source: AgentLogSource,
  plan: PlanResult,
  reason: PlanReason | "snapshot-unavailable",
  cacheHit: boolean,
  durationMs: number,
): AgentLogEvent {
  return {
    ...baseEvent(input, source, "page-plan.response"),
    plan: buildPlan(plan),
    reason,
    cacheHit,
    durationMs,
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
