import { z } from "zod";
import {
  PagePlanRequestSchema,
  PlanResultSchema,
  safetyRefusalFor,
  type PlanResult,
  type SafetyDecision,
} from "@disha/shared";
import {
  DEFAULT_SARVAM_CHAT_MODEL,
  SARVAM_CHAT_MODEL_ENV,
  resolveSarvamConfig,
  type SarvamConfig,
} from "../../../lib/sarvam";

export { SARVAM_API_KEY_ENV, SARVAM_CHAT_MODEL_ENV } from "../../../lib/sarvam";

export const REASONER_TIMEOUT_MS = 8_000;
export const MIN_PLAN_CONFIDENCE = 0.7;
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
} as const;
export const NO_STORE_HEADERS = { "Cache-Control": "no-store", ...CORS_HEADERS } as const;

/**
 * The client may pass a short restatement of the caller's request. It is part
 * of the cache intent but never part of the public bridge contract in @disha/shared.
 */
export const PagePlanApiRequestSchema = PagePlanRequestSchema.extend({
  hint: z.string().min(1).max(500).optional(),
});

export type PagePlanApiRequest = z.infer<typeof PagePlanApiRequestSchema>;

export type ReasonerConfig = SarvamConfig & { model: string };

export function readReasonerConfig(
  env: NodeJS.ProcessEnv = process.env,
): ReasonerConfig | null {
  const config = resolveSarvamConfig(env);
  if (!config) {
    return null;
  }
  return {
    ...config,
    model: config.chatModel || DEFAULT_SARVAM_CHAT_MODEL,
  };
}

export type PlanReason =
  | "found"
  | "cache-hit"
  | "low-confidence"
  | "drift"
  | "not-found"
  | "safety-refusal"
  | "model-error"
  | "unconfigured";

const NOT_FOUND_SAY = {
  hi: "मुझे यह विकल्प इस पेज पर नहीं दिख रहा। कृपया बताएँ कि आप किस विकल्प को ढूंढ रहे हैं?",
  en: "I can't see that option on this page. Which option are you looking for?",
  bn: "আমি এই পেজে সেই অপশনটি দেখতে পাচ্ছি না। আপনি কোন অপশনটি খুঁজছেন?",
} as const;

export function createNotFoundPlan(turnId: string, evidence: string): PlanResult {
  const safeEvidence =
    evidence.replace(/\s+/g, " ").trim().slice(0, 240) ||
    "no live candidate matched the request";

  return PlanResultSchema.parse({
    turnId,
    confidence: 0.2,
    evidence: safeEvidence,
    sayHi: NOT_FOUND_SAY.hi,
    sayEn: NOT_FOUND_SAY.en,
    sayBn: NOT_FOUND_SAY.bn,
    notFound: true,
  });
}

/** A sensitive-action request gets an exact refusal, never a guessed target. */
export function createSafetyRefusalPlan(
  turnId: string,
  decision: SafetyDecision,
): PlanResult {
  if (decision.action !== "refuse" || decision.category === "benign") {
    throw new Error("createSafetyRefusalPlan requires a refuse decision");
  }
  const refusal = safetyRefusalFor(decision.category);
  return PlanResultSchema.parse({
    turnId,
    confidence: 1,
    evidence: decision.reason,
    sayHi: refusal.hi,
    sayEn: refusal.en,
    sayBn: refusal.bn,
    notFound: true,
  });
}

/** A live candidate marked sensitive is never an actionable target. */
export function createSensitiveFieldRefusalPlan(turnId: string): PlanResult {
  const refusal = safetyRefusalFor("sensitive-field");
  return PlanResultSchema.parse({
    turnId,
    confidence: 1,
    evidence: "sensitive-live-candidate-rejected",
    sayHi: refusal.hi,
    sayEn: refusal.en,
    sayBn: refusal.bn,
    notFound: true,
  });
}

/** Cache intent is the caller's hint plus the approved card's identity/goal. */
export function buildPlanIntent(input: PagePlanApiRequest): string {
  return [
    input.hint?.trim(),
    input.userIntent?.rawQuery?.trim() ?? undefined,
    input.flowCard?.id.trim(),
    input.flowCard?.goal.trim(),
    input.language.trim(),
  ]
    .filter((part): part is string => Boolean(part))
    .join("\n");
}

export function buildPlanCacheKey(input: PagePlanApiRequest): string {
  return JSON.stringify([
    input.snapshot.url,
    input.snapshot.signature,
    buildPlanIntent(input),
  ]);
}
