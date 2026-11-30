import {
  buildTraceEvent,
  writeTraceLog,
} from "../../../../lib/agent-telemetry";
import {
  PageDescribeFunctionRequestSchema,
  bridgeJsonResponse,
  errorResponse,
  invokePageTool,
  resolvedTurnId,
  toPageDescribeRequest,
} from "../../../../lib/page-tool-http";

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PageDescribeFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_describe request", 400);
  }

  const turnId = resolvedTurnId(parsedBody.data);
  const response = await invokePageTool(
    toPageDescribeRequest(parsedBody.data, turnId),
  );
  writeTraceLog(
    buildTraceEvent({
      dishaSessionId: parsedBody.data.disha_session_id,
      turnId,
      stage: "tool",
      outcome: response.ok ? "success" : "failure",
      source: "bolna-page-tool",
      method: "page_describe",
      durationMs: Math.round(performance.now() - startedAt),
      firstTry: response.ok,
      detail: response.ok ? "describe-ok" : response.error.code,
    }),
  );
  return bridgeJsonResponse(response);
}
