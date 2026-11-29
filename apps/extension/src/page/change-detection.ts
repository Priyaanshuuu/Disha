import type { Snapshot } from "@disha/shared";
import { createPageSnapshot } from "./dom";

export type SnapshotChange = "initial" | "none" | "signature" | "navigation";

export function compareSnapshots(
  previous: Snapshot | null,
  next: Snapshot,
): SnapshotChange {
  if (!previous) {
    return "initial";
  }
  if (previous.url !== next.url) {
    return "navigation";
  }
  return previous.signature === next.signature ? "none" : "signature";
}

function debounce(callback: () => void, delayMs: number): (() => void) & {
  cancel: () => void;
} {
  let timer: number | undefined;
  const wrapped = () => {
    if (timer !== undefined) {
      window.clearTimeout(timer);
    }
    timer = window.setTimeout(callback, delayMs);
  };
  wrapped.cancel = () => {
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timer = undefined;
    }
  };
  return wrapped;
}

/**
 * Watches live DOM changes and reports only meaningful snapshot changes.
 * The observer is intentionally safe to install without the MV3 shell.
 */
export function installPageChangeObserver(
  document: Document,
  onChange: (snapshot: Snapshot, change: SnapshotChange) => void,
  delayMs = 150,
): () => void {
  const view = document.defaultView;
  if (!view) {
    return () => undefined;
  }

  let lastSnapshot = createPageSnapshot(document);
  const schedule = debounce(() => {
    const next = createPageSnapshot(document);
    const change = compareSnapshots(lastSnapshot, next);
    if (change === "none") {
      return;
    }
    lastSnapshot = next;
    onChange(next, change);
  }, delayMs);

  const observer = new view.MutationObserver(schedule);
  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "class", "style", "aria-hidden"],
    });
  }
  view.addEventListener("focusin", schedule, true);
  view.addEventListener("popstate", schedule);

  const originalPushState = view.history.pushState;
  const originalReplaceState = view.history.replaceState;
  view.history.pushState = function patchedPushState(...args: Parameters<typeof originalPushState>) {
    originalPushState.apply(view.history, args);
    schedule();
  };
  view.history.replaceState = function patchedReplaceState(
    ...args: Parameters<typeof originalReplaceState>
  ) {
    originalReplaceState.apply(view.history, args);
    schedule();
  };

  return () => {
    schedule.cancel();
    observer.disconnect();
    view.removeEventListener("focusin", schedule, true);
    view.removeEventListener("popstate", schedule);
    view.history.pushState = originalPushState;
    view.history.replaceState = originalReplaceState;
  };
}
