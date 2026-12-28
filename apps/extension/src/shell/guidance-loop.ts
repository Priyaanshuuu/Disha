import type { ElementCandidate, Snapshot } from "@disha/shared";

export type GuidanceMode = "page_task" | "general_query";

export interface GuidanceStep {
  stepId: string;
  subGoal: string;
}

export interface GuidancePlan {
  mode: GuidanceMode;
  task: string;
  steps: GuidanceStep[];
}

export interface GuidanceState {
  active: boolean;
  task: string;
  steps: GuidanceStep[];
  stepIndex: number;
  lastSignature: string | null;
  reGroundFailures: number;
  awaitingUserAction: boolean;
  lastGroundedTargetId: string | null;
}

export interface GroundedTarget {
  candidate: ElementCandidate;
  score: number;
}

export interface GuidanceInstruction {
  stepId: string;
  stepIndex: number;
  totalSteps: number;
  instruction: string;
  targetElementId: string | null;
  targetLabel: string | null;
  targetRole: string | null;
}

export function createGuidanceState(): GuidanceState {
  return {
    active: false,
    task: "",
    steps: [],
    stepIndex: 0,
    lastSignature: null,
    reGroundFailures: 0,
    awaitingUserAction: false,
    lastGroundedTargetId: null,
  };
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s]/g, " ").replace(/\s+/g, " ").trim();
}

const STOP_WORDS = new Set(["click","press","tap","open","go","to","the","a","an","on","in","at","for","and","then","next","step","page","website","button","link","tab","menu","item","field","option","icon","use","using","select","choose","find"]);

function tokens(value: string): string[] {
  return norm(value).split(" ").filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function computePageSignature(snapshot: Snapshot): string {
  const url = (() => { try { const u = new URL(snapshot.url); return u.origin + u.pathname; } catch { return snapshot.url; } })();
  const headings = (snapshot.candidates ?? []).filter((c) => c.role === "heading").map((c) => norm(c.name)).filter(Boolean).sort().slice(0, 20);
  const names = (snapshot.candidates ?? []).map((c) => norm(c.name)).filter(Boolean).sort().slice(0, 60);
  return [url, ...headings, "|", ...names].join("::").slice(0, 4000);
}

function goalWantsType(subGoal: string): boolean {
  return /\b(type|enter|fill|input|search|write|naam|bharo|likho)\b/i.test(subGoal);
}

export function groundSubGoal(subGoal: string, snapshot: Snapshot): GroundedTarget | null {
  const goal = tokens(subGoal);
  const rawGoal = norm(subGoal);
  if (goal.length === 0) return null;
  const wantsType = goalWantsType(subGoal);
  const scored: GroundedTarget[] = [];
  for (const c of snapshot.candidates ?? []) {
    if (!c.visible || c.sensitive) continue;
    const name = norm(c.name || "");
    if (!name) continue;
    const nameTokens = tokens(name);
    let score = 0;
    // strong exact/containment match
    if (name === rawGoal) score += 30;
    if (name.length >= 3 && rawGoal.includes(name)) score += 14;
    if (name.length >= 3 && name.includes(rawGoal) && rawGoal.length >= 3) score += 12;
    for (const t of goal) {
      if (name === t) score += 8;
      else if (nameTokens.includes(t)) score += 5;
      else if (name.includes(t)) score += 2;
    }
    if (score === 0) continue;
    // Penalize generic/empty labels hard
    if (["link", "button", "icon", "image", "menu", "click here", "here"].includes(name)) score -= 20;
    // Role weighting (small only)
    if (wantsType && (c.role === "textbox" || c.role === "searchbox" || c.role === "combobox")) score += 4;
    if (!wantsType && (c.role === "button" || c.role === "link" || c.role === "tab" || c.role === "menuitem" || c.role === "radio")) score += 2;
    if (c.interactive) score += 1;
    scored.push({ candidate: c, score });
  }
  scored.sort((a,b)=>b.score-a.score);
  const best = scored[0];
  const second = scored[1];
  if (!best) return null;
  // Strict: require strong match and clear winner.
  const strong = best.score >= 14;
  const clearWinner = !second || best.score >= second.score + 4 || best.score >= 30;
  if (!strong || !clearWinner) return null;
  return best;
}

export function buildInstruction(state: GuidanceState, target: GroundedTarget | null): GuidanceInstruction {
  const step = state.steps[state.stepIndex];
  const total = state.steps.length;
  const idx = state.stepIndex + 1;
  const label = target?.candidate.name ?? null;
  const role = target?.candidate.role ?? null;
  const base = step?.subGoal ?? state.task;
  const instruction = target
    ? `Step ${idx}/${total}: ${base}${label ? ` — use "${label}"` : ""}.`
    : `Step ${idx}/${total}: ${base}. I couldn't find a clear element for this step; please do it manually, then tell me "next".`;
  return {
    stepId: step?.stepId ?? `step-${idx}`,
    stepIndex: idx,
    totalSteps: total,
    instruction,
    targetElementId: target?.candidate.id ?? null,
    targetLabel: label,
    targetRole: role,
  };
}
