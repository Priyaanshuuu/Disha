import { z } from "zod";
import { CORS_HEADERS, NO_STORE_HEADERS } from "../page-plan/contract";
import { sarvamJson, resolveSarvamConfig, SarvamError } from "../../../lib/sarvam";

const RequestSchema = z.object({
  query: z.string().min(1).max(2000),
  language: z.string().min(1).optional(),
});

function errorResponse(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  const raw = await request.json().catch(() => null);
  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success) return errorResponse("Invalid request", 400);

  const config = resolveSarvamConfig();
  if (!config) return errorResponse("Sarvam not configured", 503);

  const { query, language } = parsed.data;
  const lang = (language || "en").toLowerCase();
  const langName = lang === "hi" ? "Hindi" : lang === "bn" ? "Bengali" : lang.startsWith("hi") ? "Hindi" : lang.startsWith("bn") ? "Bengali" : "English";
  const system = [
    "You are Disha, a helpful assistant for Indian users.",
    "The user asked a GENERAL knowledge/how-to question (not a request to click something on the current page).",
    "Answer clearly and practically in plain language.",
    `Reply in ${langName}. Keep it short (max 6 short lines or bullets).`,
    "Do NOT say 'I do not see that option' or mention page snapshots/elements.",
    "If the question is about creating an API, give practical high-level steps.",
  ].join("\n");

  try {
    const result = await sarvamJson<any>(config, {
      path: "/v1/chat/completions",
      body: {
        model: config.chatModel,
        messages: [
          { role: "system", content: system },
          { role: "user", content: query },
        ],
        temperature: 0.2,
        max_tokens: 350,
      },
      timeoutMs: 15000,
    });
    const content = result?.data?.choices?.[0]?.message?.content;
    const answer = typeof content === "string" ? content.trim() : Array.isArray(content) ? content.map((p: any) => p?.text ?? "").join("").trim() : "";
    if (!answer) return errorResponse("Empty answer", 502);
    return Response.json({ ok: true, mode: "general_query", answer }, { headers: NO_STORE_HEADERS });
  } catch (e) {
    const msg = e instanceof SarvamError ? e.message : (e instanceof Error ? e.message : String(e));
    console.error("[disha-general] error", { message: msg });
    return errorResponse("General answer failed", 502);
  }
}
