import { z } from "zod";
import { PlanResultSchema, type PlanResult } from "@disha/shared";
import {
  SARVAM_CHAT_COMPLETIONS_PATH,
  SarvamError,
  sarvamJson,
  type SarvamConfig,
} from "../../../lib/sarvam";
import { REASONER_TIMEOUT_MS, type PagePlanApiRequest } from "./contract";

type ReasonerErrorCode =
  | "upstream"
  | "invalid-response"
  | "invalid-plan"
  | "stale-turn";

export class ReasonerError extends Error {
  constructor(readonly code: ReasonerErrorCode) {
    super(`reasoner ${code}`);
    this.name = "ReasonerError";
  }
}

const ReasonerResponseSchema = z
  .object({
    choices: z
      .array(
        z
          .object({
            message: z.object({ content: z.unknown() }).passthrough(),
          })
          .passthrough(),
      )
      .min(1),
  })
  .passthrough();

const SYSTEM_PROMPT = [
  "You are Disha's background page planner for Indian government/public websites.",
  "Return ONLY one JSON object. No markdown, no prose, no audio, no tool calls.",
  "Keys: turnId (copy exactly), action, confidence (0..1), evidence, sayHi, sayEn, sayBn.",
  "action must be one of: click, fill, select, navigate, submit, none.",
  "Use targetId only when the target is confirmed in liveSnapshot.candidates; otherwise use notFound:true and omit targetId.",
  "Be strict: select a target ONLY when it clearly matches the user's explicit request. Do not guess or pick a random/nearby button.",
  "If the user request is unclear or no candidate clearly matches, return notFound:true, action:\"none\", and ask a short clarifying question mentioning the closest visible options from the snapshot.",
  "If the user asks what to do / what is on this page / guide me generally, return notFound:true, action:\"none\" and briefly list 2-3 relevant visible options from the snapshot, then ask what they want.",
  "For a visible non-sensitive button/link/tab/menu item the user explicitly asked to click/open/check/go back/continue, set action=\"click\" (or \"navigate\"/\"submit\" when appropriate) and return that targetId.",
  "Use action=\"fill\" only for a sensitive field the user must fill themselves; do not ask Disha to type secrets.",
  "The approved flow card is a hint only. The live redacted snapshot is the source of truth.",
  "If the approved flow card has empty selectorHints, treat it as stale and ignore its selectors; match only against the live snapshot.",
  "evidence must be a short label/role/near-text from the snapshot, not advice.",
  "sayHi must be short Hindi or Hinglish; sayEn must be short English; sayBn must be short Bengali. Preserve exact on-screen labels.",
  "sayHi, sayEn and sayBn must describe the concrete next action or a clarifying question. Never hand off, say goodbye, say 'you handle it', or claim the task is complete.",
  "If the live snapshot contains a matching visible control, return targetId. Use notFound only when no candidate in the live snapshot clearly matches the intent.",
  "Never claim the caller is on the right page unless targetId is returned from the live snapshot.",
  "Never return a targetId for a candidate with sensitive true; return notFound true with evidence 'sensitive-live-candidate-rejected' and speak the short self-fill refusal.",
  "Never propose typing, reading, or sharing OTP, Aadhaar, PAN, password, card/CVV, CAPTCHA, or other secret values. Sensitive fields must be filled by the user.",
  "Non-sensitive actions (click/select/navigate/submit) may be suggested only when the target is a visible non-sensitive control that matches the user's request.",
  "If two controls look equally likely, set confidence below 0.7 and prefer notFound with one clarifying question.",
].join("\n");

function buildUserMessage(input: PagePlanApiRequest): string {
  const { snapshot } = input;
  return JSON.stringify({
    turnId: input.turnId,
    language: input.language,
    intent:
      input.hint ??
      input.flowCard?.goal ??
      "Find the control the caller asked for",
    liveSnapshot: {
      url: snapshot.url,
      title: snapshot.title,
      signature: snapshot.signature,
      truncated: snapshot.truncated,
      candidates: snapshot.candidates.map((candidate) => ({
        id: candidate.id,
        role: candidate.role,
        name: candidate.name,
        visible: candidate.visible,
        interactive: candidate.interactive,
        sensitive: candidate.sensitive,
        frame: candidate.frame,
      })),
      text: snapshot.text,
    },
    approvedFlowCard: input.flowCard ?? null,
  });
}

function extractMessageContent(value: unknown): string | null {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    const chunks: string[] = [];
    for (const part of value) {
      if (typeof part === "object" && part !== null && "text" in part) {
        const text = (part as { text?: unknown }).text;
        if (typeof text === "string") {
          chunks.push(text);
        }
      }
    }
    return chunks.length > 0 ? chunks.join("") : null;
  }
  return null;
}

function parseModelJson(content: string): unknown {
  let text = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced?.[1]) {
    text = fenced[1].trim();
  }
  return JSON.parse(text) as unknown;
}

export async function requestReasonerPlan(
  input: PagePlanApiRequest,
  config: SarvamConfig & { model: string },
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<PlanResult> {
  let rawBody: unknown;
  try {
    const result = await sarvamJson<unknown>(
      config,
      {
        path: SARVAM_CHAT_COMPLETIONS_PATH,
        body: {
          model: config.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: buildUserMessage(input) },
          ],
          response_format: { type: "json_object" },
          temperature: 0,
        },
        timeoutMs: REASONER_TIMEOUT_MS,
        requestId: `page-plan-${input.turnId}`,
      },
      fetchImpl,
    );
    rawBody = result.data;
  } catch (error) {
    if (error instanceof SarvamError) {
      // Invalid JSON from Sarvam is surfaced as invalid-response for planner fallback.
      if (error.code === "invalid-response") {
        throw new ReasonerError("invalid-response");
      }
      throw new ReasonerError("upstream");
    }
    throw new ReasonerError("upstream");
  }

  const parsedBody = ReasonerResponseSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    throw new ReasonerError("invalid-response");
  }

  const content = extractMessageContent(
    parsedBody.data.choices[0].message.content,
  );
  if (!content) {
    throw new ReasonerError("invalid-response");
  }

  let rawPlan: unknown;
  try {
    rawPlan = parseModelJson(content);
  } catch {
    throw new ReasonerError("invalid-response");
  }

  // Tolerate common model shape drift (null targetId / missing optional fields) before strict validation.
  if (rawPlan && typeof rawPlan === "object" && !Array.isArray(rawPlan)) {
    const obj = { ...(rawPlan as Record<string, unknown>) };
    if (obj.targetId === null || obj.targetId === "") delete obj.targetId;
    if (obj.notFound === false) delete obj.notFound;

    // Name-based fallback (grounded): if model omitted targetId but gave clear evidence/action,
    // resolve to a unique visible non-sensitive snapshot candidate by name.
    const hasTarget = typeof obj.targetId === "string" && obj.targetId.length > 0;
    const notFound = obj.notFound === true;
    const action = typeof obj.action === "string" ? obj.action : undefined;
    const evidence = typeof obj.evidence === "string" ? obj.evidence : "";
    if (!hasTarget && !notFound && action && ["click", "navigate", "submit", "select"].includes(action)) {
      const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s]/g, " ").replace(/\s+/g, " ").trim();
      const needle = norm(evidence);
      if (needle) {
        const candidates = input.snapshot.candidates.filter((c) => c.visible && !c.sensitive);
        const scored = candidates.map((c) => {
          const name = norm(c.name || "");
          let score = 0;
          if (!name) return { c, score };
          if (name === needle) score = 100;
          else if (needle.length >= 3 && name === needle.replace(/\b(button|link|tab|option)\b/g, " ").replace(/\s+/g, " ").trim()) score = 95;
          else if (needle.length >= 4 && (name.includes(needle) || needle.includes(name))) score = 80;
          else score = 0; // no fuzzy word-hit matching (too risky / hallucination-prone)
          if (action === "click" && (c.role === "button" || c.role === "link" || c.role === "radio" || c.role === "tab" || c.role === "menuitem")) score += 2;
          return { c, score };
        }).filter((x) => x.score > 0).sort((a,b) => b.score - a.score);
        const top = scored[0];
        const second = scored[1];
        // Strict: only resolve when clearly unique.
        if (top && (top.score === 100 || top.score === 102) && (!second || second.score < 95)) {
          obj.targetId = top.c.id;
          console.info("[disha-plan] name-fallback resolved", { turnId: input.turnId, evidence, targetId: top.c.id, name: top.c.name, role: top.c.role, score: top.score });
        } else if (top && top.score >= 80 && (!second || top.score - second.score >= 20)) {
          obj.targetId = top.c.id;
          console.info("[disha-plan] name-fallback resolved", { turnId: input.turnId, evidence, targetId: top.c.id, name: top.c.name, role: top.c.role, score: top.score });
        } else {
          console.info("[disha-plan] name-fallback unresolved", { turnId: input.turnId, evidence, top: top ? { id: top.c.id, name: top.c.name, score: top.score } : null, second: second ? { id: second.c.id, name: second.c.name, score: second.score } : null });
        }
      }
    }

    rawPlan = obj;
  }

  const plan = PlanResultSchema.safeParse(rawPlan);
  if (!plan.success) {
    console.error("[disha-plan] invalid-plan", {
      turnId: input.turnId,
      issues: plan.error.issues.slice(0, 8).map((i) => ({ path: i.path.join("."), message: i.message, code: i.code })),
      rawPreview: typeof content === "string" ? content.slice(0, 800) : null,
    });
    throw new ReasonerError("invalid-plan");
  }
  if (plan.data.turnId !== input.turnId) {
    throw new ReasonerError("stale-turn");
  }
  return plan.data;
}
