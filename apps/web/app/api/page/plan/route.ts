import {
  BridgeResponseSchema,
  PlanResultSchema,
  type PlanResult,
} from "@disha/shared";
import {
  createNotFoundPlan,
  readReasonerConfig,
} from "../../page-plan/contract";
import { planPage } from "../../page-plan/service";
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
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = PagePlanFunctionRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid page_plan request", 400);
  }

  const body = parsedBody.data;
  const turnId = resolvedTurnId(body);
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
    return planResponse(
      createNotFoundPlan(turnId, `live snapshot ${detail}`),
      "snapshot-unavailable",
    );
  }

  const result = await planPage(
    {
      method: "page_plan",
      disha_session_id: body.disha_session_id,
      turnId,
      language: body.language,
      hint: body.hint,
      snapshot: snapshot.data.snapshot,
    },
    readReasonerConfig(),
  );

  return planResponse(result.plan, result.reason);
}
