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

function findInRoot(root: Document | ShadowRoot, id: string): Element | null {
  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (element.getAttribute("data-disha-id") === id) {
      return element;
    }
    const shadowRoot = (element as Element & { shadowRoot?: ShadowRoot | null })
      .shadowRoot;
    if (shadowRoot) {
      const nested = findInRoot(shadowRoot, id);
      if (nested) {
        return nested;
      }
    }
  }
  return null;
}

/** Finds a snapshot candidate across the document, shadow roots and frames. */
export function findDishaElement(document: Document, id: string): Element | null {
  if (!isSafeDishaId(id)) {
    return null;
  }

  const local = findInRoot(document, id);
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
    const nested = findInRoot(childDocument, id);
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
