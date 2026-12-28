export type IntentMode = "page_task" | "general_query";

export interface IntentDecision {
  mode: IntentMode;
  reason: string;
}

const PAGE_TASK_WORDS = [
  "where", "find", "click", "open", "go to", "goto", "fill", "select", "choose", "download", "upload", "submit",
  "next", "back", "continue", "scroll", "press", "tap", "check", "login", "sign in", "search", "type",
  "this page", "on this page", "button", "form", "field", "option", "link", "menu", "tab", "section",
  "create", "add", "generate", "make", "setup", "set up", "configure", "enable", "disable", "copy",
  "api key", "key", "account", "profile", "settings",
  "kaha", "kidhar", "dikhao", "kholo", "dabao", "bharo", "chuno", "agle", "pichhe",
];

const GENERAL_QUERY_WORDS = [
  "how can i", "how do i", "how to", "what is", "what are", "explain", "why", "teach me", "steps to create",
  "steps to", "meaning of", "define", "difference between",
  "kaise banaye", "kya hai", "samjhao",
];

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff\s?]/g, " ").replace(/\s+/g, " ").trim();
}

export function classifyIntent(query: string, snapshotCandidateNames: string[] = []): IntentDecision {
  const q = norm(query);
  if (!q) return { mode: "page_task", reason: "empty-default-page-task" };

  const hasPageTaskWord = PAGE_TASK_WORDS.some((w) => q.includes(w));
  const hasGeneralWord = GENERAL_QUERY_WORDS.some((w) => q.includes(w));

  // If query mentions a visible candidate label, prefer page task.
  const mentionsVisibleCandidate = snapshotCandidateNames.some((name) => {
    const n = norm(name);
    return n.length >= 3 && (q.includes(n) || n.includes(q));
  });
  if (mentionsVisibleCandidate) {
    return { mode: "page_task", reason: "mentions-visible-candidate" };
  }

  if (hasGeneralWord && !hasPageTaskWord) {
    return { mode: "general_query", reason: "general-howto-or-explain" };
  }

  if (hasGeneralWord && hasPageTaskWord) {
    // Ambiguous: prefer PAGE_TASK for how-to action questions that may refer to current app/page
    // (e.g. "how can I create an API key?"). Keep pure definitions/explanations general.
    const definitional = ["what is", "what are", "explain", "meaning of", "define", "difference between", "why ", "kya hai", "samjhao"].some((w) => q.includes(w));
    const actionOnPage = ["api key", "access key", "secret key", "account", "profile", "settings", "password", "otp", "download", "upload", "submit", "fill", "select", "login", "sign in", "connect", "copy", "delete", "remove", "button", "form", "field", "this page"].some((w) => q.includes(w))
      || (/\b(create|add|generate|make|setup|set up|configure|enable|disable)\b/.test(q) && /\b(key|token|account|profile|setting|project|workspace|app|webhook|role|member|billing)\b/.test(q));
    if (!definitional && actionOnPage) return { mode: "page_task", reason: "ambiguous-howto-but-page-action" };
    const hasPageObject = ["this page", "on this page", "button", "form", "field", "option", "link", "here", "this"].some((w) => q.includes(w));
    if (hasPageObject) return { mode: "page_task", reason: "ambiguous-but-page-object" };
    return { mode: "general_query", reason: "ambiguous-default-general" };
  }

  if (hasPageTaskWord) return { mode: "page_task", reason: "page-task-keyword" };

  // Ambiguous: default to PAGE_TASK only when mentions visible candidate label (handled above), otherwise GENERAL_QUERY.
  return { mode: "general_query", reason: "ambiguous-default-general" };
}

export function looksLikeHowTo(query: string): boolean {
  const q = norm(query);
  return ["how can i", "how do i", "how to", "what is", "explain", "why", "steps to", "create", "kaise", "kya hai"].some((w) => q.includes(w));
}
