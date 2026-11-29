import {
  PageHighlightFunctionRequestSchema,
  bridgeJsonResponse,
  errorResponse,
  invokePageTool,
  resolvedTurnId,
  toPageHighlightRequest,
} from "../../../../lib/page-tool-http";

export async function POST(request: Request): Promise<Response> {
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PageHighlightFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_highlight request", 400);
  }

  const response = await invokePageTool(
    toPageHighlightRequest(parsedBody.data, resolvedTurnId(parsedBody.data)),
  );
  return bridgeJsonResponse(response);
}
