import type { ScrollBlock } from "./types";

const STICKY_MARGIN_PX = 8;
const MAX_STICKY_HEADER_PX = 200;

/**
 * Returns the downward scroll needed to clear a sticky header. Only scrolling
 * is adjusted; no click, focus change, autofill or submission happens here.
 */
export function stickyAdjustment(
  top: number,
  block: ScrollBlock,
  inset: number,
): number {
  if (top < inset + STICKY_MARGIN_PX) {
    return top - inset - STICKY_MARGIN_PX;
  }
  if (block === "center" && top > inset + STICKY_MARGIN_PX) {
    return 0;
  }
  return 0;
}

export function stickyHeaderInset(document: Document): number {
  let inset = 0;
  const selector = "header,[role='banner'],[data-disha-sticky]";

  for (const element of Array.from(document.querySelectorAll(selector))) {
    const style = document.defaultView?.getComputedStyle(element);
    if (!style || (style.position !== "sticky" && style.position !== "fixed")) {
      continue;
    }
    const rect = element.getBoundingClientRect();
    if (rect.height > 0) {
      inset = Math.max(inset, rect.bottom);
    }
  }

  return Math.min(inset, MAX_STICKY_HEADER_PX);
}

export function scrollDishaElementIntoView(
  element: Element,
  block: ScrollBlock = "center",
): void {
  element.scrollIntoView({ block, behavior: "auto" });

  const view = element.ownerDocument.defaultView;
  if (!view) {
    return;
  }

  const rect = element.getBoundingClientRect();
  const adjustment = stickyAdjustment(
    rect.top,
    block,
    stickyHeaderInset(element.ownerDocument),
  );
  if (adjustment !== 0) {
    view.scrollBy(0, adjustment);
  }
}
