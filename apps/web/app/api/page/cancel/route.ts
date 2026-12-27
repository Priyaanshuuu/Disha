import { z } from "zod";
import { DishaSessionIdSchema } from "../../../../lib/bridge-protocol";
import { getBridgeHub } from "../../../../lib/bridge-runtime";
import { NO_STORE_HEADERS } from "../../../../lib/page-tool-http";

const CancelRequestSchema = z
  .object({
    disha_session_id: DishaSessionIdSchema,
    turnId: z.string().min(1).max(128).optional(),
    reason: z.string().min(1).max(200).optional(),
  })
  .strict();

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const parsed = CancelRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid cancel request" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const cancelled = getBridgeHub().cancelSession(parsed.data.disha_session_id);
  return Response.json(
    {
      ok: true,
      cancelled,
      turnId: parsed.data.turnId ?? null,
    },
    { headers: NO_STORE_HEADERS },
  );
}
