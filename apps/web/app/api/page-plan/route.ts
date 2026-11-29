import { PlanResultSchema } from "@disha/shared";
import {
  NO_STORE_HEADERS,
  PagePlanApiRequestSchema,
  readReasonerConfig,
} from "./contract";
import { planPage } from "./service";

function errorResponse(message: string, status: number): Response {
  return Response.json(
    { error: message },
    { status, headers: NO_STORE_HEADERS },
  );
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PagePlanApiRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page-plan request", 400);
  }

  const result = await planPage(parsedBody.data, readReasonerConfig());
  const responseBody = PlanResultSchema.safeParse(result.plan);
  if (!responseBody.success) {
    return errorResponse("Invalid page-plan result", 500);
  }

  const durationMs = Math.round(performance.now() - startedAt);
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
