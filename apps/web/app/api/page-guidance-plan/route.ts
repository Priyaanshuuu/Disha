import { z } from "zod";
import { CORS_HEADERS, NO_STORE_HEADERS } from "../page-plan/contract";
import { sarvamJson, resolveSarvamConfig, SarvamError } from "../../../lib/sarvam";

const Req = z.object({
  query: z.string().min(1).max(2000),
  language: z.string().min(1).optional(),
  previous: z.object({
    lastCommand: z.string().optional(),
    lastResult: z.string().optional(),
  }).optional(),
  snapshot: z.object({
    url: z.string().optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    candidates: z.array(z.object({ role: z.string().optional(), name: z.string().optional(), region: z.string().optional(), sensitive: z.boolean().optional() })).optional(),
  }).optional(),
});

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
}

function json(data: unknown, status = 200) { return Response.json(data, { status, headers: NO_STORE_HEADERS }); }

export async function POST(request: Request): Promise<Response> {
  const raw = await request.json().catch(() => null);
  const parsed = Req.safeParse(raw);
  if (!parsed.success) return json({ error: "Invalid request" }, 400);
  const { query, language, snapshot, previous } = parsed.data;
  const config = resolveSarvamConfig();
  if (!config) return json({ error: "Sarvam not configured" }, 503);

  const lang = (language || "en").toLowerCase().startsWith("hi") ? "Hindi" : (language || "en").toLowerCase().startsWith("bn") ? "Bengali" : "English";
  const candidates = (snapshot?.candidates ?? []).slice(0, 60).map((c) => ({ role: c.role, name: c.name, region: c.region, sensitive: c.sensitive }));
  const system = [
    "You plan webpage tasks for Disha, a step-by-step browser guide.",
    "Return ONLY JSON. No markdown.",
    "Output shape: {\"mode\":\"page_task\"|\"general_query\",\"task\":string,\"steps\":[{\"stepId\":string,\"subGoal\":string}]}",
    "If the query is general knowledge not about using the current page, return mode=general_query and steps=[].",
    "For page_task: produce 2-6 short ordered sub-goals. One action per step. Use visible page labels when possible.",
    "Use previous context only when the new query clearly refers to it; otherwise follow the new query.",
    "Never include sensitive values. Never tell user to type OTP/Aadhaar/PAN/password/CVV.",
    `Keep subGoal text short and in ${lang} when natural.`,
  ].join("\n");
  const user = JSON.stringify({ query, previous: previous ?? null, page: { url: snapshot?.url, title: snapshot?.title, text: (snapshot?.text || "").slice(0, 1200), candidates } });
  try {
    const result = await sarvamJson<any>(config, {
      path: "/v1/chat/completions",
      body: {
        model: config.chatModel,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        temperature: 0.2,
        max_tokens: 500,
      },
      timeoutMs: 15000,
    });
    const content = result?.data?.choices?.[0]?.message?.content;
    const text = typeof content === "string" ? content.trim() : "";
    const cleaned = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
    const obj = JSON.parse(cleaned);
    const mode = obj?.mode === "general_query" ? "general_query" : "page_task";
    const steps = Array.isArray(obj?.steps) ? obj.steps.slice(0, 8).map((s: any, i: number) => ({ stepId: String(s?.stepId || `step-${i+1}`), subGoal: String(s?.subGoal || "").trim() })).filter((s: any) => s.subGoal) : [];
    return json({ mode, task: String(obj?.task || query), steps });
  } catch (e) {
    const msg = e instanceof SarvamError ? e.message : (e instanceof Error ? e.message : String(e));
    console.error("[disha-guidance-plan] error", { message: msg });
    // Fallback: single-step page task
    return json({ mode: "page_task", task: query, steps: [{ stepId: "step-1", subGoal: query }] });
  }
}
