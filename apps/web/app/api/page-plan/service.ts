import {
  classifySafetyRequest,
  PlanResultSchema,
  type PlanResult,
} from "@disha/shared";
import {
  buildPlanCacheKey,
  createNotFoundPlan,
  createSafetyRefusalPlan,
  createSensitiveFieldRefusalPlan,
  MIN_PLAN_CONFIDENCE,
  type PagePlanApiRequest,
  type PlanReason,
  type ReasonerConfig,
} from "./contract";
import {
  pagePlanCache,
  restoreCachedPlan,
  type PlanCache,
} from "./cache";
import { ReasonerError, requestReasonerPlan } from "./reasoner";

export interface PlanPageOptions {
  fetchImpl?: typeof fetch;
  cache?: PlanCache;
}

export interface PlanPageResult {
  plan: PlanResult;
  reason: PlanReason;
  cacheHit: boolean;
}

function normalizeEvidence(evidence: string): string {
  return evidence.replace(/\s+/g, " ").trim().slice(0, 240);
}

function reasonerErrorCode(error: unknown): string {
  return error instanceof ReasonerError ? error.code : "upstream";
}

export async function planPage(
  input: PagePlanApiRequest,
  config: ReasonerConfig | null,
  options: PlanPageOptions = {},
): Promise<PlanPageResult> {
  const safety = classifySafetyRequest(input.hint ?? "");
  if (safety.action === "refuse") {
    return {
      plan: createSafetyRefusalPlan(input.turnId, safety),
      reason: "safety-refusal",
      cacheHit: false,
    };
  }

  const cache = options.cache ?? pagePlanCache;
  const cacheKey = buildPlanCacheKey(input);
  const cached = cache.get(cacheKey);
  if (cached) {
    return {
      plan: restoreCachedPlan(cached, input.turnId),
      reason: "cache-hit",
      cacheHit: true,
    };
  }

  if (!config) {
    return {
      plan: createNotFoundPlan(input.turnId, "reasoner is not configured"),
      reason: "unconfigured",
      cacheHit: false,
    };
  }

  let modelPlan: PlanResult;
  try {
    modelPlan = await requestReasonerPlan(
      input,
      config,
      options.fetchImpl,
    );
  } catch (error) {
    return {
      plan: createNotFoundPlan(
        input.turnId,
        `reasoner ${reasonerErrorCode(error)}`,
      ),
      reason: "model-error",
      cacheHit: false,
    };
  }

  if (modelPlan.notFound === true) {
    return {
      plan: createNotFoundPlan(
        input.turnId,
        "no live candidate matched the request",
      ),
      reason: "not-found",
      cacheHit: false,
    };
  }

  if (modelPlan.confidence < MIN_PLAN_CONFIDENCE) {
    return {
      plan: createNotFoundPlan(
        input.turnId,
        "ambiguous live candidates",
      ),
      reason: "low-confidence",
      cacheHit: false,
    };
  }

  const target = input.snapshot.candidates.find(
    (candidate) => candidate.id === modelPlan.targetId,
  );
  if (!target || !target.visible || !target.interactive) {
    return {
      plan: createNotFoundPlan(
        input.turnId,
        `live snapshot has no visible candidate ${modelPlan.targetId ?? "unknown"}`,
      ),
      reason: "drift",
      cacheHit: false,
    };
  }
  if (target.sensitive === true) {
    return {
      plan: createSensitiveFieldRefusalPlan(input.turnId),
      reason: "safety-refusal",
      cacheHit: false,
    };
  }

  const plan = PlanResultSchema.parse({
    ...modelPlan,
    evidence: normalizeEvidence(modelPlan.evidence),
  });
  cache.set(cacheKey, plan);

  return { plan, reason: "found", cacheHit: false };
}
