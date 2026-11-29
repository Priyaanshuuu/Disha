import { createPageSnapshot } from "../src/page/dom";
import {
  clearHighlights,
  highlightByCandidate,
  installHighlightTracker,
  type HighlightHandle,
} from "../src/page/highlight";

interface OverlayInfo {
  present: boolean;
  ariaHidden: string | null;
  lang: string | null;
  tooltip: string | null;
  outsideShadowRing: boolean;
  ring: { x: number; y: number; width: number; height: number; display: string } | null;
  tooltipRect: { x: number; y: number } | null;
  target: { x: number; y: number; width: number; height: number };
  scrollY: number;
  viewport: { width: number; height: number };
  clicks: number;
  submissions: number;
  noteValue: string | null;
  reducedMotion: boolean;
}

interface FixtureApi {
  prepare(): Array<{ id: string; name: string }>;
  show(lang: "hi" | "en"): boolean;
  remove(): void;
  mutate(): void;
  info(): OverlayInfo;
}

let handle: HighlightHandle | undefined;
let stopTracker: (() => void) | undefined;
const counts = { clicks: 0, submissions: 0 };

for (const id of ["target", "submit"]) {
  document.getElementById(id)?.addEventListener("click", () => {
    counts.clicks += 1;
  });
}
document.getElementById("mock-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  counts.submissions += 1;
});

const api: FixtureApi = {
  prepare: () => {
    const snapshot = createPageSnapshot(document, { hint: "status" });
    return snapshot.candidates.map(({ id, name }) => ({ id, name }));
  },
  show: (lang) => {
    const id = document.getElementById("target")?.getAttribute("data-disha-id");
    if (!id) {
      return false;
    }
    handle =
      highlightByCandidate(document, {
        id,
        tooltip: "Check status",
        lang,
        durationMs: 30_000,
        block: "start",
      }) ?? undefined;
    if (handle) {
      stopTracker = installHighlightTracker(document, handle);
    }
    return Boolean(handle);
  },
  remove: () => {
    stopTracker?.();
    stopTracker = undefined;
    handle?.remove();
    handle = undefined;
    clearHighlights(document);
  },
  mutate: () => {
    const target = document.getElementById("target");
    const marker = document.createElement("p");
    marker.textContent = "Minor DOM change";
    target?.before(marker);
  },
  info: () => {
    const host = document.getElementById("disha-overlay-root");
    const shadow = host?.shadowRoot;
    const ring = shadow?.querySelector<HTMLElement>('[data-disha-part="ring"]');
    const tooltip =
      shadow?.querySelector<HTMLElement>('[data-disha-part="tooltip"]');
    const ringRect = ring?.getBoundingClientRect();
    const tooltipRect = tooltip?.getBoundingClientRect();
    const targetRect = document
      .getElementById("target")!
      .getBoundingClientRect();

    return {
      present: Boolean(host && ring && tooltip),
      ariaHidden: host?.getAttribute("aria-hidden") ?? null,
      lang: host?.getAttribute("lang") ?? null,
      tooltip: tooltip?.textContent ?? null,
      outsideShadowRing: document.querySelector(".disha-ring") !== null,
      ring: ringRect
        ? {
            x: ringRect.x,
            y: ringRect.y,
            width: ringRect.width,
            height: ringRect.height,
            display: window.getComputedStyle(ring!).display,
          }
        : null,
      tooltipRect: tooltipRect
        ? { x: tooltipRect.x, y: tooltipRect.y }
        : null,
      target: {
        x: targetRect.x,
        y: targetRect.y,
        width: targetRect.width,
        height: targetRect.height,
      },
      scrollY: window.scrollY,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      clicks: counts.clicks,
      submissions: counts.submissions,
      noteValue:
        (document.getElementById("note") as HTMLInputElement | null)?.value ??
        null,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    };
  },
};

(window as Window & { __dishaHighlightFixture?: FixtureApi }).__dishaHighlightFixture =
  api;
