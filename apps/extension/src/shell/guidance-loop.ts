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

function tokens(value: string): string[] {
  return norm(value).split(" ").filter((t) => t.length > 1);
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
  if (goal.length === 0) return null;
  const wantsType = goalWantsType(subGoal);
  let best: GroundedTarget | null = null;
  for (const c of snapshot.candidates ?? []) {
    if (!c.visible || c.sensitive) continue;
    const name = norm(c.name || "");
    if (!name) continue;
    const nameTokens = tokens(name);
    let score = 0;
    for (const t of goal) {
      if (name === t) score += 8;
      else if (name.includes(t)) score += 3;
      else if (nameTokens.includes(t)) score += 4;
    }
    if (score === 0) continue;
    // Role weighting
    if (wantsType && (c.role === "textbox" || c.role === "searchbox" || c.role === "combobox")) score += 6;
    if (!wantsType && (c.role === "button" || c.role === "link" || c.role === "tab" || c.role === "menuitem" || c.role === "radio")) score += 4;
    if (c.interactive) score += 2;
    // Prefer main/dialog over nav for task actions
    if (c.region === "main" || c.region === "dialog") score += 2;
    if (c.region === "nav") score -= 1;
    if (!best || score > best.score) best = { candidate: c, score };
  }
  if (!best || best.score < 4) return null;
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
