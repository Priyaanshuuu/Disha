import { absoluteRect, findDishaElement, type PageRect } from "./find-element";
import { scrollDishaElementIntoView } from "./scroll";
import type { ScrollBlock } from "./types";

const OVERLAY_HOST_ID = "disha-overlay-root";
const TOOLTIP_WIDTH = 260;
const TOOLTIP_HEIGHT = 48;

const OVERLAY_CSS = `
  :host { all: initial; }
  .disha-ring {
    position: fixed;
    top: 0;
    left: 0;
    box-sizing: border-box;
    border: 3px solid #f97316;
    border-radius: 8px;
    box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.18), 0 0 0 5px rgba(249, 115, 22, 0.22);
    pointer-events: none;
    animation: disha-pulse 1.4s ease-in-out infinite;
    will-change: transform, width, height;
  }
  .disha-tooltip {
    position: fixed;
    top: 0;
    left: 0;
    box-sizing: border-box;
    max-width: 260px;
    padding: 10px 12px;
    border-radius: 8px;
    background: #0f172a;
    color: #ffffff;
    font: 600 13px/1.35 system-ui, sans-serif;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.35);
    pointer-events: none;
    will-change: transform;
  }
  @keyframes disha-pulse {
    0%, 100% { border-color: #fb923c; }
    50% { border-color: #ea580c; }
  }
  @media (prefers-reduced-motion: reduce) {
    .disha-ring { animation: none; border-width: 4px; }
  }
`;

export type HighlightLanguage = "hi" | "en" | string;

export interface HighlightOptions {
  id: string;
  tooltip: string;
  lang: HighlightLanguage;
  durationMs?: number;
  block?: ScrollBlock;
}

export interface HighlightHandle {
  readonly id: string;
  readonly tooltipText: string;
  readonly visible: boolean;
  reposition(): boolean;
  remove(): void;
}

export interface OverlayParts {
  host: HTMLElement;
  shadow: ShadowRoot;
  ring: HTMLElement;
  tooltip: HTMLElement;
}

export function normalizeHighlightLanguage(lang: HighlightLanguage): "hi" | "en" {
  return /^hi(?:$|[-_])/i.test(lang.trim()) ? "hi" : "en";
}

export function formatTooltip(
  label: string,
  lang: HighlightLanguage,
): string {
  const prefix = normalizeHighlightLanguage(lang) === "hi" ? "दिशा" : "Disha";
  return `${prefix}: “${label.slice(0, 200)}”`;
}

export function tooltipPosition(
  rect: PageRect,
  viewport: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.max(
    8,
    Math.min(rect.x, Math.max(8, viewport.width - TOOLTIP_WIDTH - 8)),
  );
  const below = rect.bottom + 10;
  const top =
    below + TOOLTIP_HEIGHT + 8 <= viewport.height
      ? below
      : Math.max(8, rect.top - TOOLTIP_HEIGHT - 10);
  return { left, top };
}

function ensureOverlay(document: Document): OverlayParts | null {
  let host = document.getElementById(OVERLAY_HOST_ID);
  if (!host) {
    host = document.createElement("div");
    host.id = OVERLAY_HOST_ID;
    host.setAttribute("aria-hidden", "true");
    host.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147483647;";
    (document.body ?? document.documentElement).append(host);
  }

  const shadow =
    host.shadowRoot ?? host.attachShadow?.({ mode: "open" });
  if (!shadow) {
    return null;
  }

  if (!shadow.querySelector("style[data-disha-overlay-css]")) {
    const style = document.createElement("style");
    style.setAttribute("data-disha-overlay-css", "true");
    style.textContent = OVERLAY_CSS;
    shadow.append(style);
  }

  let ring = shadow.querySelector<HTMLElement>('[data-disha-part="ring"]');
  if (!ring) {
    ring = document.createElement("div");
    ring.className = "disha-ring";
    ring.setAttribute("data-disha-part", "ring");
    shadow.append(ring);
  }

  let tooltip = shadow.querySelector<HTMLElement>('[data-disha-part="tooltip"]');
  if (!tooltip) {
    tooltip = document.createElement("div");
    tooltip.className = "disha-tooltip";
    tooltip.setAttribute("data-disha-part", "tooltip");
    shadow.append(tooltip);
  }

  return { host, shadow, ring, tooltip };
}

/** Mounts one reversible overlay; the target is re-found on every reposition. */
export function mountHighlight(
  document: Document,
  options: HighlightOptions,
): HighlightHandle | null {
  const parts = ensureOverlay(document);
  if (!parts) {
    return null;
  }

  const lang = normalizeHighlightLanguage(options.lang);
  const tooltipText = formatTooltip(options.tooltip, options.lang);
  parts.host.setAttribute("lang", lang);
  parts.tooltip.textContent = tooltipText;

  let visible = false;
  let clearTimer: (() => void) | undefined;
  const view = document.defaultView;

  const handle: HighlightHandle = {
    id: options.id,
    tooltipText,
    get visible() {
      return visible;
    },
    reposition() {
      const target = findDishaElement(document, options.id);
      if (!target) {
        parts.ring.style.display = "none";
        parts.tooltip.style.display = "none";
        visible = false;
        return false;
      }

      const rect = absoluteRect(target, document);
      const viewport = {
        width: view?.innerWidth ?? 1280,
        height: view?.innerHeight ?? 720,
      };
      const position = tooltipPosition(rect, viewport);

      parts.ring.style.display = "block";
      parts.ring.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
      parts.ring.style.width = `${Math.max(1, rect.width)}px`;
      parts.ring.style.height = `${Math.max(1, rect.height)}px`;
      parts.tooltip.style.display = "block";
      parts.tooltip.style.transform = `translate(${position.left}px, ${position.top}px)`;
      visible = true;
      return true;
    },
    remove() {
      clearTimer?.();
      parts.host.remove();
      visible = false;
    },
  };

  visible = handle.reposition();

  if (visible && options.durationMs !== undefined) {
    if (view) {
      const timer = view.setTimeout(() => handle.remove(), options.durationMs);
      clearTimer = () => view.clearTimeout(timer);
    } else {
      const timer = setTimeout(() => handle.remove(), options.durationMs);
      clearTimer = () => clearTimeout(timer);
    }
  }

  return visible ? handle : null;
}

/**
 * Scroll first, then highlight. The only page mutation is scroll position;
 * no click, focus change, autofill or form submission occurs.
 */
export function highlightByCandidate(
  document: Document,
  options: HighlightOptions,
): HighlightHandle | null {
  const target = findDishaElement(document, options.id);
  if (!target) {
    return null;
  }
  scrollDishaElementIntoView(target, options.block ?? "center");
  return mountHighlight(document, options);
}

/** Keeps the ring aligned through minor DOM changes, scroll and resize. */
export function installHighlightTracker(
  document: Document,
  handle: HighlightHandle,
  onLost?: () => void,
): () => void {
  const view = document.defaultView;
  if (!view) {
    return () => undefined;
  }

  let scheduled = false;
  const update = () => {
    if (!handle.reposition()) {
      handle.remove();
      onLost?.();
    }
  };
  const schedule = () => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    view.requestAnimationFrame(() => {
      scheduled = false;
      update();
    });
  };

  const observer = new view.MutationObserver(schedule);
  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "aria-hidden", "data-disha-id"],
    });
  }
  view.addEventListener("scroll", schedule, true);
  view.addEventListener("resize", schedule);

  return () => {
    observer.disconnect();
    view.removeEventListener("scroll", schedule, true);
    view.removeEventListener("resize", schedule);
  };
}

export function clearHighlights(document: Document): void {
  document.getElementById(OVERLAY_HOST_ID)?.remove();
}
