import {
  PageScrollFunctionRequestSchema,
  bridgeJsonResponse,
  errorResponse,
  invokePageTool,
  resolvedTurnId,
  toPageScrollRequest,
} from "../../../../lib/page-tool-http";

export async function POST(request: Request): Promise<Response> {
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PageScrollFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_scroll request", 400);
  }

  const response = await invokePageTool(
    toPageScrollRequest(parsedBody.data, resolvedTurnId(parsedBody.data)),
  );
  return bridgeJsonResponse(response);
}
