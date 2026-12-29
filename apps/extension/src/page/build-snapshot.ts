import {
  MAX_SNAPSHOT_BYTES,
  type ElementCandidate,
  type Snapshot,
} from "@disha/shared";
import { SENSITIVE_FIELD_NAME, redactCandidateName, redactText } from "./redaction";
import type { Bbox, ElementView, SnapshotSource } from "./types";

// Configurable caps (tune per site without editing logic).
export const SNAPSHOT_LIMITS = {
  maxCandidates: 120,
  maxTextChars: 4_000,
  maxUrlChars: 2_048,
  maxTitleChars: 300,
} as const;

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function fnv1a32(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function roundBbox(bbox: Bbox): Bbox {
  return [
    Math.round(bbox[0]),
    Math.round(bbox[1]),
    Math.round(bbox[2]),
    Math.round(bbox[3]),
  ];
}

function intersectsViewport(view: ElementView, source: SnapshotSource): boolean {
  const viewport = source.viewport;
  if (!viewport || viewport.width <= 0 || viewport.height <= 0) {
    return false;
  }
  const [x, y, width, height] = view.bbox;
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  return (
    centerX >= 0 &&
    centerY >= 0 &&
    centerX <= viewport.width &&
    centerY <= viewport.height
  );
}

function hintTerms(hint: string | undefined): string[] {
  return redactText(hint ?? "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length > 2);
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s]/g, " ").replace(/\s+/g, " ").trim();
}

function isHintPinned(view: ElementView, source: SnapshotSource): boolean {
  const hint = norm(source.hint ?? "");
  if (!hint) return false;
  const name = norm(redactCandidateName(view.name, view.role));
  if (!name) return false;
  if (name === hint) return true;
  if (hint.length >= 3 && (name.includes(hint) || hint.includes(name))) return true;
  const terms = hintTerms(source.hint);
  return terms.length > 0 && terms.every((t) => name.includes(t));
}

function rank(view: ElementView, source: SnapshotSource): number {
  const terms = hintTerms(source.hint);
  const name = redactCandidateName(view.name, view.role).toLowerCase();
  let score = 0;
  if (view.interactive) {
    score += 40;
  } else if (view.role === "heading") {
    score += 18;
  }
  if (intersectsViewport(view, source)) {
    score += 20;
  }
  if (terms.some((term) => name.includes(term))) {
    score += 30;
  }
  // Prefer main content / forms over nav/sidebar chrome.
  if (view.region === "main") score += 18;
  if (view.region === "dialog") score += 16;
  if (view.region === "nav" || view.region === "aside" || view.region === "footer") score -= 10;
  // Slight boost for form-like controls (helps central forms).
  if (["textbox", "combobox", "button", "searchbox", "checkbox", "radio"].includes(view.role) && view.region !== "nav") score += 4;
  // On-demand section focus ("second thing"): strongly prefer requested section.
  const sec = source.section;
  if (sec && sec !== "all") {
    if (sec === "form") {
      if (["textbox","searchbox","combobox","spinbutton","checkbox","radio","button"].includes(view.role)) score += 60;
      if (view.region === "main" || view.region === "dialog") score += 20;
    } else {
      if (view.region === sec) score += 80;
      else score -= 15;
    }
  }
  if (view.sensitive) {
    score -= 5;
  }
  return score;
}

/** Hash of the visible, redacted structure. Bbox and timestamp are excluded. */
export function computeSnapshotSignature(
  elements: ElementView[],
  url: string,
): string {
  const basis = elements
    .filter((element) => element.visible)
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((element) =>
      [
        element.key,
        element.role,
        element.sensitive
          ? SENSITIVE_FIELD_NAME
          : redactCandidateName(element.name, element.role),
        element.interactive ? "i" : "n",
        element.frame ?? "",
      ].join("|"),
    );

  return fnv1a32([url, ...basis].join("\n"));
}

function toCandidate(view: ElementView, pinned = false): ElementCandidate & { __pinned?: boolean } {
  const id = view.key.slice(0, 240) || "css-unknown";
  const candidate: ElementCandidate & { __pinned?: boolean } = {
    id,
    role: view.role.slice(0, 32) || "generic",
    name: view.sensitive
      ? SENSITIVE_FIELD_NAME
      : redactCandidateName(view.name, view.role),
    selector:
      view.selector.slice(0, 240) || `[data-disha-id="${id}"]`,
    ...(view.frame ? { frame: view.frame.slice(0, 80) } : {}),
    visible: view.visible,
    bbox: roundBbox(view.bbox),
    interactive: view.interactive,
    sensitive: view.sensitive,
    ...(view.region ? { region: view.region } : {}),
  };
  if (pinned) candidate.__pinned = true;
  return candidate;
}

/**
 * Turns DOM-free element views into a schema-valid, size-bounded snapshot.
 * Redaction happens here as a second layer even if the adapter forgot it.
 */
export function buildSnapshotFromElements(
  elements: ElementView[],
  source: SnapshotSource,
): Snapshot {
  const limits = SNAPSHOT_LIMITS;
  const visible = elements.filter((element) => element.visible).slice();
  const ranked = visible.sort((a, b) => {
    const difference = rank(b, source) - rank(a, source);
    return difference === 0 ? a.order - b.order : difference;
  });

  // Force-include hint-matched candidates (never dropped by cap/trim).
  const pinned: ElementView[] = [];
  const rest: ElementView[] = [];
  for (const v of ranked) {
    if (isHintPinned(v, source)) pinned.push(v);
    else rest.push(v);
  }
  if (pinned.length > 0) {
    console.debug("[disha-snapshot] pinned hint candidates", { hint: source.hint, count: pinned.length, names: pinned.map((v) => v.name).slice(0, 10) });
  }

  const requestedSection = source.section && source.section !== "all" ? source.section : null;
  const cap = requestedSection ? Math.max(limits.maxCandidates, 160) : limits.maxCandidates;
  const pinnedKept = pinned.slice(0, cap);
  // Balanced whole-page coverage: nav + main + dialog + footer/aside/other.
  const buckets: Record<string, ElementView[]> = { dialog: [], main: [], nav: [], aside: [], footer: [], other: [] };
  for (const v of rest) (buckets[v.region ?? "other"] ?? buckets.other).push(v);
  const order = requestedSection === "nav" ? ["nav","main","dialog","other","aside","footer"] as const
    : requestedSection === "dialog" ? ["dialog","main","nav","other","aside","footer"] as const
    : requestedSection === "aside" ? ["aside","main","nav","dialog","other","footer"] as const
    : requestedSection === "footer" ? ["footer","main","nav","dialog","other","aside"] as const
    : requestedSection === "form" ? ["main","dialog","nav","other","aside","footer"] as const
    : ["main", "nav", "dialog", "other", "aside", "footer"] as const;
  const picked: ElementView[] = [];
  const seen = new Set<ElementView>();
  // Round-robin so we don't lose side nav or main content.
  let progress = true;
  while (picked.length < (cap - pinnedKept.length) && progress) {
    progress = false;
    for (const key of order) {
      const arr = buckets[key];
      const next = arr.shift();
      if (!next) continue;
      if (seen.has(next)) continue;
      picked.push(next);
      seen.add(next);
      progress = true;
      if (picked.length >= (cap - pinnedKept.length)) break;
    }
  }
  const restKept = picked;
  const dropped = rest.filter((v) => !new Set([...pinnedKept, ...restKept]).has(v));
  if (dropped.length > 0) {
    console.debug("[disha-snapshot] candidates dropped by cap", { dropped: dropped.length, labels: dropped.slice(0, 10).map((v) => v.name) });
  }

  const candidates = [...pinnedKept.map((v) => toCandidate(v, true)), ...restKept.map((v) => toCandidate(v, false))];

  // Structured whole-page digest (helps planner understand full page, not just central area).
  const byRegion = (region: string) => visible.filter((v) => v.region === region);
  const fmt = (v: ElementView) => {
    const n = redactCandidateName(v.name, v.role).replace(/\s+/g, " ").trim().slice(0, 60);
    return n ? `${v.role}:${n}` : "";
  };
  const list = (arr: ElementView[], n: number) => Array.from(new Set(arr.map(fmt).filter(Boolean))).slice(0, n).join(" | ");
  const headings = visible.filter((v) => v.role === "heading").slice(0, 12).map((v) => redactCandidateName(v.name, v.role)).filter(Boolean);
  const forms = visible.filter((v) => ["textbox","searchbox","combobox","spinbutton","checkbox","radio"].includes(v.role)).slice(0, 20);
  const summary = [
    `URL: ${source.url}`,
    source.title ? `Title: ${source.title}` : "",
    headings.length ? `Headings: ${headings.join(" | ")}` : "",
    `Nav: ${list(byRegion("nav"), 20) || "(none)"}`,
    `Main: ${list(byRegion("main"), 30) || "(none)"}`,
    `Dialog: ${list(byRegion("dialog"), 12) || "(none)"}`,
    `Aside: ${list(byRegion("aside"), 10) || "(none)"}`,
    `Footer: ${list(byRegion("footer"), 10) || "(none)"}`,
    forms.length ? `Form fields: ${list(forms, 20)}` : "",
  ].filter(Boolean).join("\n");
  const text = redactText([summary, source.text].filter(Boolean).join("\n\n").slice(0, limits.maxTextChars));

  const snapshot: Snapshot & { candidates: Array<ElementCandidate & { __pinned?: boolean }> } = {
    url: source.url.slice(0, limits.maxUrlChars),
    title: redactText(source.title).slice(0, limits.maxTitleChars),
    ts: source.ts ?? Date.now(),
    signature: computeSnapshotSignature(elements, source.url),
    candidates,
    text,
    truncated:
      ranked.length > cap || source.text.length > limits.maxTextChars || Boolean(summary),
  };

  while (
    byteLength(JSON.stringify(snapshot)) > MAX_SNAPSHOT_BYTES &&
    snapshot.candidates.length > 1
  ) {
    // Trim low-ranked (non-pinned) candidates first; never trim pinned.
    let idx = -1;
    for (let i = snapshot.candidates.length - 1; i >= 0; i--) {
      if (!snapshot.candidates[i].__pinned) { idx = i; break; }
    }
    if (idx < 0) break; // only pinned remain
    const removed = snapshot.candidates.splice(idx, 1)[0];
    console.debug("[disha-snapshot] candidate trimmed by byte budget", { label: removed?.name, id: removed?.id });
    snapshot.truncated = true;
  }

  while (
    byteLength(JSON.stringify(snapshot)) > MAX_SNAPSHOT_BYTES &&
    snapshot.text.length > 0
  ) {
    snapshot.text = snapshot.text.slice(
      0,
      Math.max(0, Math.floor(snapshot.text.length * 0.75) - 1),
    );
    snapshot.truncated = true;
  }

  if (byteLength(JSON.stringify(snapshot)) > MAX_SNAPSHOT_BYTES) {
    snapshot.title = snapshot.title.slice(0, 80);
    snapshot.url = snapshot.url.slice(0, 512);
    snapshot.truncated = true;
  }

  // strip internal marker
  snapshot.candidates = snapshot.candidates.map((c: any) => {
    const { __pinned, ...rest } = c;
    return rest as ElementCandidate;
  });
  return snapshot;
}
