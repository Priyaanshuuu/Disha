import {
  MAX_SNAPSHOT_BYTES,
  type ElementCandidate,
  type Snapshot,
} from "@disha/shared";
import { SENSITIVE_FIELD_NAME, redactCandidateName, redactText } from "./redaction";
import type { Bbox, ElementView, SnapshotSource } from "./types";

const MAX_CANDIDATES = 50;
const MAX_TEXT_CHARS = 1_400;
const MAX_URL_CHARS = 2_048;
const MAX_TITLE_CHARS = 300;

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

function toCandidate(view: ElementView): ElementCandidate {
  const id = view.key.slice(0, 240) || "css-unknown";
  return {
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
  };
}

/**
 * Turns DOM-free element views into a schema-valid, size-bounded snapshot.
 * Redaction happens here as a second layer even if the adapter forgot it.
 */
export function buildSnapshotFromElements(
  elements: ElementView[],
  source: SnapshotSource,
): Snapshot {
  const ranked = elements
    .filter((element) => element.visible)
    .slice()
    .sort((a, b) => {
      const difference = rank(b, source) - rank(a, source);
      return difference === 0 ? a.order - b.order : difference;
    });

  const snapshot: Snapshot = {
    url: source.url.slice(0, MAX_URL_CHARS),
    title: redactText(source.title).slice(0, MAX_TITLE_CHARS),
    ts: source.ts ?? Date.now(),
    signature: computeSnapshotSignature(elements, source.url),
    candidates: ranked.slice(0, MAX_CANDIDATES).map(toCandidate),
    text: redactText(source.text.slice(0, MAX_TEXT_CHARS)),
    truncated:
      ranked.length > MAX_CANDIDATES || source.text.length > MAX_TEXT_CHARS,
  };

  while (
    byteLength(JSON.stringify(snapshot)) > MAX_SNAPSHOT_BYTES &&
    snapshot.candidates.length > 1
  ) {
    snapshot.candidates.pop();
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

  return snapshot;
}
