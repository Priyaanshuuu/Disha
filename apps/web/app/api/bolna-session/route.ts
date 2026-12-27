import { writeAgentLog, buildSessionMintLog } from "../../../lib/agent-telemetry";
import { buildCallTimeGrounding } from "../../../lib/session-grounding";
import {
  BOLNA_AGENT_ID_ENV,
  BOLNA_API_KEY_ENV,
  BOLNA_SESSION_ENDPOINT,
  BolnaMintRequestSchema,
  BolnaSessionSchema,
  NO_STORE_HEADERS,
} from "./session";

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
  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = BolnaMintRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid session request", 400);
  }

  const apiKey = process.env[BOLNA_API_KEY_ENV];
  const agentId = process.env[BOLNA_AGENT_ID_ENV];
  if (!apiKey || !agentId) {
    return errorResponse(
      "Bolna session service is not configured. Set BOLNA_API_KEY and BOLNA_AGENT_ID in the server environment.",
      500,
    );
  }

  const userData = parsedBody.data.user_data;
  const pageUrl =
    typeof userData.page_url === "string" ? userData.page_url : undefined;
  const pageTitle =
    typeof userData.page_title === "string" ? userData.page_title : undefined;
  const language =
    typeof userData.agent_language === "string"
      ? userData.agent_language
      : "en";
  const grounding = await buildCallTimeGrounding({
    pageUrl,
    pageTitle,
    language,
  });
  const enrichedUserData = {
    ...userData,
    // Injected into the hosted agent prompt as {{disha_grounding}}. Hints only:
    // page_plan still has to confirm a live targetId before any instruction.
    disha_grounding: grounding.grounding,
  };
  writeAgentLog(
    buildSessionMintLog({
      dishaSessionId: userData.disha_session_id,
      userDataKeys: Object.keys(enrichedUserData),
      language,
      pageUrl,
      groundingCardId: grounding.cardId,
      groundingPortal: grounding.portal,
      groundingStepCount: grounding.stepCount,
    }),
  );

  let upstream: Response;
  try {
    upstream = await fetch(BOLNA_SESSION_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        agent_id: agentId,
        user_data: enrichedUserData,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return errorResponse("Bolna session request failed", 502);
  }

  if (!upstream.ok) {
    const status =
      upstream.status >= 400 && upstream.status < 500
        ? upstream.status
        : 502;
    return errorResponse("Bolna session mint failed", status);
  }

  const rawSession: unknown = await upstream.json().catch(() => null);
  const session = BolnaSessionSchema.safeParse(rawSession);
  if (!session.success) {
    return errorResponse("Invalid Bolna session response", 502);
  }

  return Response.json(session.data, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
