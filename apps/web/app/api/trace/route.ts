import {
  parseIncomingTraceEvent,
  writeTraceLog,
} from "../../../lib/agent-telemetry";
import { NO_STORE_HEADERS, errorResponse } from "../../../lib/page-tool-http";

export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const event = parseIncomingTraceEvent(body);
  if (!event) {
    return errorResponse("Invalid turn trace event", 400);
  }

  writeTraceLog(event);
  return Response.json(
    { ok: true, turnId: event.turnId },
    { status: 202, headers: NO_STORE_HEADERS },
  );
}
