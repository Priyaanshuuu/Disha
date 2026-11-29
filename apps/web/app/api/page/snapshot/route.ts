import {
  PageSnapshotFunctionRequestSchema,
  bridgeJsonResponse,
  errorResponse,
  invokePageTool,
  resolvedTurnId,
  toPageSnapshotRequest,
} from "../../../../lib/page-tool-http";

export async function POST(request: Request): Promise<Response> {
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PageSnapshotFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_snapshot request", 400);
  }

  const response = await invokePageTool(
    toPageSnapshotRequest(parsedBody.data, resolvedTurnId(parsedBody.data)),
  );
  return bridgeJsonResponse(response);
}
