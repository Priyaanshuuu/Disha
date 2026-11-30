import {
  BridgeResponseSchema,
  PlanResultSchema,
  type PlanResult,
} from "@disha/shared";
import {
  buildPagePlanRequestLog,
  buildPagePlanResponseLog,
  buildPagePlanUnavailableLog,
  buildTraceEvent,
  writeAgentLog,
  writeTraceLog,
} from "../../../../lib/agent-telemetry";
import {
  createNotFoundPlan,
  readReasonerConfig,
} from "../../page-plan/contract";
import { planPage } from "../../page-plan/service";
import {
  loadApprovedFlowCards,
  selectApprovedFlowCard,
} from "../../../../lib/flow-card-store";
import {
  NO_STORE_HEADERS,
  PagePlanFunctionRequestSchema,
  errorResponse,
  invokePageTool,
  resolvedTurnId,
  toPageSnapshotRequest,
} from "../../../../lib/page-tool-http";

function planResponse(
  plan: PlanResult,
  reason: string,
  flowCardId: string | null = null,
  drift: string[] = [],
): Response {
  const parsed = PlanResultSchema.safeParse(plan);
  if (!parsed.success) {
    return errorResponse("Invalid page_plan result", 500);
  }
  return Response.json(parsed.data, {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "X-Disha-Plan-Reason": reason,
      "X-Disha-Flow-Card": flowCardId ?? "none",
      "X-Disha-Card-Drift": drift.length > 0 ? drift.join(",") : "none",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PagePlanFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_plan request", 400);
  }

  const body = parsedBody.data;
  const turnId = resolvedTurnId(body);
  const bridgeStartedAt = performance.now();
  const snapshotResponse = await invokePageTool(
    toPageSnapshotRequest(
      {
        disha_session_id: body.disha_session_id,
        reason: `Find the requested control: ${body.hint}`,
        hint: body.hint,
      },
      turnId,
    ),
  );
  const bridgeDurationMs = Math.round(performance.now() - bridgeStartedAt);
  writeTraceLog(
    buildTraceEvent({
      dishaSessionId: body.disha_session_id,
      turnId,
      stage: "bridge",
      outcome: snapshotResponse.ok ? "success" : "failure",
      source: "bolna-page-plan",
      method: "page_snapshot",
      durationMs: bridgeDurationMs,
      detail: snapshotResponse.ok
        ? "live-snapshot-ok"
        : snapshotResponse.error.code,
    }),
  );
  const snapshot = BridgeResponseSchema.safeParse(snapshotResponse);
  if (
    !snapshot.success ||
    !snapshot.data.ok ||
    snapshot.data.method !== "page_snapshot"
  ) {
    const detail =
      snapshot.success && !snapshot.data.ok
        ? snapshot.data.error.code
        : "invalid-live-snapshot";
    const plan = createNotFoundPlan(turnId, `live snapshot ${detail}`);
    writeAgentLog(
      buildPagePlanUnavailableLog(
        {
          disha_session_id: body.disha_session_id,
          turnId,
          language: body.language,
          hint: body.hint,
        },
        "bolna-page-plan",
        plan,
        Math.round(performance.now() - startedAt),
      ),
    );
    writeTraceLog(
      buildTraceEvent({
        dishaSessionId: body.disha_session_id,
        turnId,
        stage: "fallback",
        outcome: "failure",
        source: "bolna-page-plan",
        method: "page_plan",
        durationMs: Math.round(performance.now() - startedAt),
        detail: "snapshot-unavailable",
      }),
    );
    return planResponse(plan, "snapshot-unavailable");
  }

  const approvedCards = await loadApprovedFlowCards();
  const selection = selectApprovedFlowCard(approvedCards, {
    snapshot: snapshot.data.snapshot,
    hint: body.hint,
    language: body.language,
  });

  const planInput = {
    method: "page_plan" as const,
    disha_session_id: body.disha_session_id,
    turnId,
    language: body.language,
    hint: body.hint,
    snapshot: snapshot.data.snapshot,
    flowCard: selection.card ?? undefined,
  };
  writeAgentLog(
    buildPagePlanRequestLog(planInput, "bolna-page-plan", selection.drift),
  );

  const reasonerStartedAt = performance.now();
  const result = await planPage(planInput, readReasonerConfig());
  const reasonerDurationMs = Math.round(performance.now() - reasonerStartedAt);
  writeTraceLog(
    buildTraceEvent({
      dishaSessionId: body.disha_session_id,
      turnId,
      stage: "reasoner",
      outcome: result.plan.notFound === true ? "failure" : "success",
      source: "bolna-page-plan",
      method: "page_plan",
      durationMs: reasonerDurationMs,
      confidence: result.plan.confidence,
      firstTry: result.plan.notFound !== true,
      cacheHit: result.cacheHit,
      detail: result.reason,
    }),
  );
  writeAgentLog(
    buildPagePlanResponseLog(
      planInput,
      "bolna-page-plan",
      result.plan,
      result.reason,
      result.cacheHit,
      Math.round(performance.now() - startedAt),
      selection.drift,
    ),
  );

  writeTraceLog(
    buildTraceEvent({
      dishaSessionId: body.disha_session_id,
      turnId,
      stage: "answer",
      outcome: result.plan.notFound === true ? "failure" : "success",
      source: "bolna-page-plan",
      method: "page_plan",
      durationMs: Math.round(performance.now() - startedAt),
      confidence: result.plan.confidence,
      firstTry: result.plan.notFound !== true,
      detail: "server-verified-answer-total",
    }),
  );

  return planResponse(
    result.plan,
    result.reason,
    selection.card?.id ?? null,
    selection.drift,
  );
}
