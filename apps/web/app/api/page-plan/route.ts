import { PlanResultSchema } from "@disha/shared";
import {
  NO_STORE_HEADERS,
  PagePlanApiRequestSchema,
  readReasonerConfig,
} from "./contract";
import {
  buildPagePlanRequestLog,
  buildPagePlanResponseLog,
  writeAgentLog,
} from "../../../lib/agent-telemetry";
import { planPage } from "./service";

function errorResponse(message: string, status: number): Response {
  return Response.json(
    { error: message },
    { status, headers: NO_STORE_HEADERS },
  );
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PagePlanApiRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page-plan request", 400);
  }

  writeAgentLog(buildPagePlanRequestLog(parsedBody.data, "reasoner-direct"));
  console.info("[disha-plan] request", {
    sessionId: parsedBody.data.disha_session_id,
    turnId: parsedBody.data.turnId,
    language: parsedBody.data.language,
    hint: parsedBody.data.hint,
    url: parsedBody.data.snapshot.url,
    title: parsedBody.data.snapshot.title,
    candidates: parsedBody.data.snapshot.candidates.length,
    truncated: parsedBody.data.snapshot.truncated,
    textLength: parsedBody.data.snapshot.text?.length ?? 0,
    candidateSummary: parsedBody.data.snapshot.candidates.map((c) => ({ id: c.id, role: c.role, name: c.name, sensitive: c.sensitive })),
  });

  const result = await planPage(parsedBody.data, readReasonerConfig());
  const responseBody = PlanResultSchema.safeParse(result.plan);
  if (!responseBody.success) {
    return errorResponse("Invalid page-plan result", 500);
  }

  const durationMs = Math.round(performance.now() - startedAt);
  writeAgentLog(
    buildPagePlanResponseLog(
      parsedBody.data,
      "reasoner-direct",
      responseBody.data,
      result.reason,
      result.cacheHit,
      durationMs,
    ),
  );
  console.info("[disha-plan] response", {
    turnId: parsedBody.data.turnId,
    reason: result.reason,
    cacheHit: result.cacheHit,
    durationMs,
    targetId: responseBody.data.targetId,
    action: responseBody.data.action,
    notFound: responseBody.data.notFound,
    confidence: responseBody.data.confidence,
    evidence: responseBody.data.evidence,
    sayEn: responseBody.data.sayEn,
  });

  return Response.json(responseBody.data, {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "Server-Timing": `page-plan;dur=${durationMs}`,
      "X-Disha-Plan-Cache": result.cacheHit ? "hit" : "miss",
      "X-Disha-Plan-Reason": result.reason,
    },
  });
}
