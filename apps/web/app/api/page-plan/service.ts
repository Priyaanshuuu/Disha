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
import { findFlowCard } from "../../../lib/knowledge";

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
  const intentHint = input.hint ?? input.userIntent?.rawQuery ?? "";
  const safety = classifySafetyRequest(intentHint);
  if (safety.action === "refuse") {
    return {
      plan: createSafetyRefusalPlan(input.turnId, safety),
      reason: "safety-refusal",
      cacheHit: false,
    };
  }

  // Knowledge grounding (Step 11): attach a matching approved flow card when missing.
  const knowledge = input.flowCard
    ? null
    : findFlowCard({ url: input.snapshot.url, title: input.snapshot.title, hint: intentHint });
  const resolvedInput: PagePlanApiRequest = {
    ...input,
    ...(intentHint && !input.hint ? { hint: intentHint } : {}),
    ...(knowledge ? { flowCard: knowledge.flowCard } : {}),
  };
  if (knowledge) {
    console.info("[disha-knowledge] flowCard selected", {
      turnId: input.turnId,
      flowCardId: knowledge.flowCard.id,
      score: knowledge.score,
      reason: knowledge.reason,
      url: input.snapshot.url,
    });
  }

  const cache = options.cache ?? pagePlanCache;
  const cacheKey = buildPlanCacheKey(resolvedInput);
  const cached = cache.get(cacheKey);
  if (cached) {
    return {
      plan: restoreCachedPlan(cached, resolvedInput.turnId),
      reason: "cache-hit",
      cacheHit: true,
    };
  }

  if (!config) {
    return {
      plan: createNotFoundPlan(resolvedInput.turnId, "reasoner is not configured"),
      reason: "unconfigured",
      cacheHit: false,
    };
  }

  let modelPlan: PlanResult;
  try {
    modelPlan = await requestReasonerPlan(
      resolvedInput,
      config,
      options.fetchImpl,
    );
  } catch (error) {
    return {
      plan: createNotFoundPlan(
        resolvedInput.turnId,
        `reasoner ${reasonerErrorCode(error)}`,
      ),
      reason: "model-error",
      cacheHit: false,
    };
  }

  if (modelPlan.notFound === true) {
    // Preserve model's clarifying/guidance message (it may ask what the user wants).
    const plan = PlanResultSchema.parse({
      ...modelPlan,
      targetId: undefined,
      notFound: true,
      evidence: normalizeEvidence(modelPlan.evidence),
    });
    return {
      plan,
      reason: "not-found",
      cacheHit: false,
    };
  }

  if (modelPlan.confidence < MIN_PLAN_CONFIDENCE) {
    return {
      plan: createNotFoundPlan(
        resolvedInput.turnId,
        "ambiguous live candidates",
      ),
      reason: "low-confidence",
      cacheHit: false,
    };
  }

  let target = resolvedInput.snapshot.candidates.find(
    (candidate) => candidate.id === modelPlan.targetId,
  );
  if ((!target || !target.visible || !target.interactive) && modelPlan.targetId) {
    // Name fallback: model may have returned a name/label instead of candidate ID.
    const needle = modelPlan.targetId.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s]/g, " ").replace(/\s+/g, " ").trim();
    const byName = resolvedInput.snapshot.candidates.filter((c) => c.visible && c.interactive && !c.sensitive);
    const exact = byName.filter((c) => c.name.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s]/g, " ").replace(/\s+/g, " ").trim() === needle);
    if (exact.length === 1) {
      target = exact[0];
      console.info("[disha-plan] targetId-name-fallback", { turnId: resolvedInput.turnId, from: modelPlan.targetId, to: target.id, name: target.name });
    }
  }
  if (!target || !target.visible || !target.interactive) {
    return {
      plan: createNotFoundPlan(
        resolvedInput.turnId,
        `live snapshot has no visible candidate ${modelPlan.targetId ?? "unknown"}`,
      ),
      reason: "drift",
      cacheHit: false,
    };
  }
  if (target.sensitive === true) {
    return {
      plan: createSensitiveFieldRefusalPlan(resolvedInput.turnId),
      reason: "safety-refusal",
      cacheHit: false,
    };
  }

  const plan = PlanResultSchema.parse({
    ...modelPlan,
    targetId: target.id,
    evidence: normalizeEvidence(modelPlan.evidence),
  });
  cache.set(cacheKey, plan);

  return { plan, reason: "found", cacheHit: false };
}
