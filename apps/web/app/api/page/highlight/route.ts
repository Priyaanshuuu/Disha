import {
  buildTraceEvent,
  writeTraceLog,
} from "../../../../lib/agent-telemetry";
import {
  PageHighlightFunctionRequestSchema,
  bridgeJsonResponse,
  errorResponse,
  invokePageTool,
  resolvedTurnId,
  toPageHighlightRequest,
} from "../../../../lib/page-tool-http";

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PageHighlightFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_highlight request", 400);
  }

  const turnId = resolvedTurnId(parsedBody.data);
  const response = await invokePageTool(
    toPageHighlightRequest(parsedBody.data, turnId),
  );
  writeTraceLog(
    buildTraceEvent({
      dishaSessionId: parsedBody.data.disha_session_id,
      turnId,
      stage: "tool",
      outcome: response.ok ? "success" : "failure",
      source: "bolna-page-tool",
      method: "page_highlight",
      durationMs: Math.round(performance.now() - startedAt),
      firstTry: response.ok,
      detail: response.ok ? "highlight-ok" : response.error.code,
    }),
  );
  return bridgeJsonResponse(response);
}
