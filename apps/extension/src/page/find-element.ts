export interface PageRect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

const SAFE_DISHA_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_TARGET_LENGTH = 240;

export function isSafeDishaId(id: string): boolean {
  return SAFE_DISHA_ID.test(id);
}

function toRect(rect: DOMRect): PageRect {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
  };
}

function findInRoot(
  root: Document | ShadowRoot,
  target: string,
): Element | null {
  if (isSafeDishaId(target)) {
    for (const element of Array.from(root.querySelectorAll("*"))) {
      if (element.getAttribute("data-disha-id") === target) {
        return element;
      }
    }
  } else {
    try {
      const match = root.querySelector(target);
      if (match) {
        return match;
      }
    } catch {
      // A stale or malformed selector must not throw inside a page tool.
    }
  }

  for (const element of Array.from(root.querySelectorAll("*"))) {
    const shadowRoot = (element as Element & { shadowRoot?: ShadowRoot | null })
      .shadowRoot;
    if (shadowRoot) {
      const nested = findInRoot(shadowRoot, target);
      if (nested) {
        return nested;
      }
    }
  }
  return null;
}

/**
 * Finds a snapshot candidate across the document, shadow roots and frames.
 * New snapshots use read-only CSS selectors; legacy `data-disha-id` values are
 * still accepted for cached cards and older panel sessions.
 */
export function findDishaElement(
  document: Document,
  target: string,
): Element | null {
  if (target.length === 0 || target.length > MAX_TARGET_LENGTH) {
    return null;
  }

  const local = findInRoot(document, target);
  if (local) {
    return local;
  }

  for (const iframe of Array.from(document.querySelectorAll("iframe"))) {
    let childDocument: Document | null;
    try {
      childDocument = iframe.contentDocument;
    } catch {
      childDocument = null;
    }
    if (!childDocument) {
      continue;
    }
    const nested = findInRoot(childDocument, target);
    if (nested) {
      return nested;
    }
  }

  return null;
}

/**
 * Converts a target rect into the viewport coordinate space of `rootDocument`.
 * An overlay mounted in an iframe must use that iframe's coordinates; an
 * overlay mounted in the parent may cross into child frames.
 */
export function absoluteRect(
  element: Element,
  rootDocument: Document = element.ownerDocument,
): PageRect {
  let rect = toRect(element.getBoundingClientRect());
  let document = element.ownerDocument;

  while (document !== rootDocument && document.defaultView?.frameElement) {
    const frame = document.defaultView.frameElement;
    const frameRect = toRect(frame.getBoundingClientRect());
    rect = {
      x: rect.x + frameRect.x,
      y: rect.y + frameRect.y,
      width: rect.width,
      height: rect.height,
      top: rect.top + frameRect.top,
      left: rect.left + frameRect.left,
      right: rect.right + frameRect.x,
      bottom: rect.bottom + frameRect.y,
    };
    document = frame.ownerDocument;
  }

  return rect;
}
