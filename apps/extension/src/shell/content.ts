import type { BridgeRequest, BridgeResponse } from "@disha/shared";
import { installPageChangeObserver } from "../page/change-detection";
import { createPageSnapshot } from "../page/dom";
import { findDishaElement } from "../page/find-element";
import {
  clearHighlights,
  highlightByCandidate,
  installHighlightTracker,
  type HighlightHandle,
} from "../page/highlight";
import { scrollDishaElementIntoView } from "../page/scroll";
import {
  getChrome,
  sendRuntimeMessage,
  type ChromeApi,
  type ChromeMessageSender,
} from "./chrome-api";
import {
  WorkerToContentSchema,
  bridgeError,
} from "./protocol";

export interface ContentController {
  stop(): void;
}

export function startContent(
  pageDocument: Document,
  api: ChromeApi = getChrome(),
): ContentController {
  let activeHandle: HighlightHandle | undefined;
  let stopTracker: (() => void) | undefined;

  const clear = (): void => {
    stopTracker?.();
    stopTracker = undefined;
    activeHandle?.remove();
    activeHandle = undefined;
    clearHighlights(pageDocument);
  };

  const handleBridge = async (
    request: BridgeRequest,
  ): Promise<BridgeResponse> => {
    switch (request.method) {
      case "page_snapshot": {
        const hint = request.hint ?? request.reason;
        // Priority 6: if a hint is provided, wait briefly for a matching element to appear (late render).
        if (hint) {
          const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s]/g, " ").replace(/\s+/g, " ").trim();
          const needle = norm(hint);
          if (needle.length >= 2) {
            const hasMatch = () => {
              const els = Array.from(pageDocument.querySelectorAll("button,a,[role],input,select,textarea,label"));
              return els.some((el) => {
                const text = norm((el.textContent || (el as HTMLElement).innerText || "").slice(0, 120));
                return text && (text === needle || text.includes(needle) || needle.includes(text));
              });
            };
            if (!hasMatch()) {
              await new Promise<void>((resolve) => {
                let done = false;
                const finish = () => { if (done) return; done = true; obs.disconnect(); clearTimeout(t); resolve(); };
                const obs = new MutationObserver(() => { if (hasMatch()) finish(); });
                obs.observe(pageDocument.documentElement || pageDocument, { childList: true, subtree: true, characterData: true });
                const t = setTimeout(finish, 1500);
              });
            }
          }
        }
        const snapshot = createPageSnapshot(pageDocument, {
          hint,
          section: (request as any).section,
        });
        return {
          ok: true,
          method: "page_snapshot",
          disha_session_id: request.disha_session_id,
          turnId: request.turnId,
          snapshot,
        };
      }
      case "page_highlight": {
        clear();
        const handle = highlightByCandidate(pageDocument, {
          id: request.id,
          tooltip: request.tooltip,
          lang: request.lang,
          durationMs: request.durationMs,
        });
        if (!handle) {
          return bridgeError(
            request,
            "TARGET_NOT_FOUND",
            "That element is not in the live page snapshot.",
          );
        }
        activeHandle = handle;
        stopTracker = installHighlightTracker(pageDocument, handle);
        return {
          ok: true,
          method: "page_highlight",
          disha_session_id: request.disha_session_id,
          turnId: request.turnId,
          visible: handle.visible,
        };
      }
      case "page_scroll": {
        const target = findDishaElement(pageDocument, request.id);
        if (!target) {
          return bridgeError(
            request,
            "TARGET_NOT_FOUND",
            "That element is not in the live page snapshot.",
          );
        }
        scrollDishaElementIntoView(target, request.block);
        return {
          ok: true,
          method: "page_scroll",
          disha_session_id: request.disha_session_id,
          turnId: request.turnId,
        };
      }
      case "page_describe": {
        const candidate = createPageSnapshot(pageDocument).candidates.find(
          (item) => item.id === request.id,
        );
        if (!candidate) {
          return bridgeError(
            request,
            "TARGET_NOT_FOUND",
            "That element is not in the live page snapshot.",
          );
        }
        return {
          ok: true,
          method: "page_describe",
          disha_session_id: request.disha_session_id,
          turnId: request.turnId,
          name: candidate.name,
          role: candidate.role,
          context: pageDocument.title,
        };
      }
      case "page_click": {
        const target = findDishaElement(pageDocument, request.id);
        if (!target) {
          return bridgeError(
            request,
            "TARGET_NOT_FOUND",
            "That element is not in the live page snapshot.",
          );
        }
        const el = target as HTMLElement;
        const tag = el.tagName.toLowerCase();
        const type = (el.getAttribute("type") || "").toLowerCase();
        const sensitiveType = ["password", "email", "tel", "number", "search", "text", "url"];
        const isTextEntry = tag === "textarea" || el.isContentEditable || (tag === "input" && sensitiveType.includes(type || "text"));
        if (isTextEntry) {
          return bridgeError(
            request,
            "SENSITIVE_TARGET",
            "This field needs to be filled by you. Disha will not type sensitive information.",
          );
        }
        el.scrollIntoView?.({ block: "center", inline: "nearest" });
        el.click();
        return {
          ok: true,
          method: "page_click",
          disha_session_id: request.disha_session_id,
          turnId: request.turnId,
          clicked: true,
        };
      }
      case "page_plan":
        return bridgeError(
          request,
          "UNSUPPORTED_METHOD",
          "Planning is handled by the reasoner, not the content script.",
        );
      case "page_state":
        return {
          ok: true,
          method: "page_state",
          disha_session_id: request.disha_session_id,
          turnId: "state",
        };
    }
  };

  const listener = (
    raw: unknown,
    sender: ChromeMessageSender,
    sendResponse: (response?: unknown) => void,
  ): boolean => {
    if (api.runtime.id && sender.id && sender.id !== api.runtime.id) {
      return false;
    }
    const parsed = WorkerToContentSchema.safeParse(raw);
    if (!parsed.success) {
      return false;
    }
    if (parsed.data.type === "content:cancel") {
      clear();
      return false;
    }
    const request = parsed.data.request;
    void handleBridge(request)
      .then((response) => sendResponse(response))
      .catch(() =>
        sendResponse(
          bridgeError(
            request,
            "CONTENT_FAILED",
            "The page could not complete that request.",
          ),
        ),
      );
    return true;
  };

  api.runtime.onMessage.addListener(listener);

  const stopObserver = installPageChangeObserver(
    pageDocument,
    (snapshot, change) => {
      if (change === "signature" || change === "navigation") {
        clear();
      }
      void sendRuntimeMessage(api, {
        type: "content:state",
        signature: snapshot.signature,
        url: snapshot.url,
      });
    },
  );

  void sendRuntimeMessage(api, {
    type: "content:ready",
    url: pageDocument.location.href,
  });

  return {
    stop() {
      api.runtime.onMessage.removeListener(listener);
      stopObserver();
      clear();
    },
  };
}
