import {
  PageDescribeFunctionRequestSchema,
  bridgeJsonResponse,
  errorResponse,
  invokePageTool,
  resolvedTurnId,
  toPageDescribeRequest,
} from "../../../../lib/page-tool-http";

export async function POST(request: Request): Promise<Response> {
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PageDescribeFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_describe request", 400);
  }

  const response = await invokePageTool(
    toPageDescribeRequest(parsedBody.data, resolvedTurnId(parsedBody.data)),
  );
  return bridgeJsonResponse(response);
}
