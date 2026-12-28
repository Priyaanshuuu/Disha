import type { FlowCard } from "@disha/shared";
import { FLOW_CARDS } from "./flows";

export type KnowledgeMatch = {
  flowCard: FlowCard;
  score: number;
  reason: string;
};

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s]/g, " ").replace(/\s+/g, " ").trim();
}

function includesAny(hay: string, needles: string[]): boolean {
  return needles.some((n) => n && hay.includes(n));
}

export function findFlowCard(input: { url?: string; title?: string; hint?: string }): KnowledgeMatch | null {
  const url = norm(input.url ?? "");
  const title = norm(input.title ?? "");
  const hint = norm(input.hint ?? "");
  const hay = `${url} ${title} ${hint}`;

  let best: KnowledgeMatch | null = null;
  for (const card of FLOW_CARDS) {
    let score = 0;
    const reasons: string[] = [];
    const portal = norm(card.portal);
    if (portal && hay.includes(portal)) { score += 4; reasons.push("portal"); }
    for (const src of card.sourceUrls) {
      try {
        const host = norm(new URL(src).hostname);
        if (host && url.includes(host)) { score += 5; reasons.push("host"); }
      } catch {}
    }
    const goalWords = norm(card.goal).split(" ").filter((w) => w.length > 3);
    for (const w of goalWords) if (hint.includes(w)) { score += 1; reasons.push(`goal:${w}`); }
    const hintWords = ["status", "check", "aadhaar", "uidai", "download", "login", "mock", "portal", "application", "api", "key", "sarvam", "indus", "create"];
    for (const w of hintWords) if (hint.includes(w) && (norm(card.goal).includes(w) || norm(card.id).includes(w) || portal.includes(w) || url.includes(w))) score += 1;
    if (includesAny(url, ["localhost", "127.0.0.1"]) && card.id.includes("mock-portal")) { score += 6; reasons.push("localhost-mock"); }
    if (url.includes("uidai") && card.id.includes("uidai")) { score += 6; reasons.push("uidai-domain"); }
    if ((url.includes("indus sarvam") || url.includes("sarvam")) && card.id.includes("sarvam-indus")) { score += 6; reasons.push("sarvam-domain"); }
    if (score > 0 && (!best || score > best.score)) {
      best = { flowCard: card, score, reason: reasons.join(",") || "keyword" };
    }
  }

  if (!best || best.score < 3) return null;
  return best;
}
