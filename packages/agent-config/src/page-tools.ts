import { z } from "zod";
import type { CustomFunction, CustomFunctionValue } from "@disha/shared";

export const PageToolLanguageSchema = z.enum(["hi", "en", "bn"]);
export type PageToolLanguage = z.infer<typeof PageToolLanguageSchema>;

export const PageToolNameSchema = z.enum([
  "page_plan",
  "page_snapshot",
  "page_highlight",
  "page_scroll",
  "page_describe",
]);
export type PageToolName = z.infer<typeof PageToolNameSchema>;

export const ToolApiOriginSchema = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    return url.protocol === "https:" || (url.protocol === "http:" && isLocal);
  }, "Page tool origin must be HTTPS or a local development URL");

const preCallMessages: Record<PageToolLanguage, Record<PageToolName, string>> = {
  hi: {
    page_plan: "एक सेकंड, मैं पेज देख रहा हूँ…",
    page_snapshot: "मैं मौजूदा पेज पढ़ रहा हूँ।",
    page_highlight: "मैं वह विकल्प पेज पर दिखा रहा हूँ।",
    page_scroll: "मैं वह विकल्प पेज पर ला रहा हूँ।",
    page_describe: "मैं उस विकल्प की जानकारी देख रहा हूँ।",
  },
  en: {
    page_plan: "One moment, let me look at the page.",
    page_snapshot: "I am reading the current page.",
    page_highlight: "I am highlighting that option on the page.",
    page_scroll: "I am bringing that option into view.",
    page_describe: "I am checking that option for you.",
  },
  bn: {
    page_plan: "এক সেকেন্ড, আমি পেজটি দেখছি…",
    page_snapshot: "আমি বর্তমান পেজটি পড়ছি।",
    page_highlight: "আমি সেই অপশনটি পেজে দেখাচ্ছি।",
    page_scroll: "আমি সেই অপশনটি দৃশ্যমান করছি।",
    page_describe: "আমি সেই অপশনটি সম্পর্কে জানছি।",
  },
};

const descriptions: Record<PageToolLanguage, Record<PageToolName, string>> = {
  hi: {
    page_plan:
      "Call this before answering anything about the current government page. It reads the live page and returns a short instruction with a target id. Speak only the returned sayHi text and never invent a target.",
    page_snapshot:
      "Use only when you need the raw redacted candidate list, or when page_plan says the page is not clear. Never ask the caller for details already visible on the page.",
    page_highlight:
      "Use when the caller asks where a control is. Highlight the exact target id from page_plan; do not change any value and do not click.",
    page_scroll:
      "Use before highlighting when the target may be off-screen. Scroll only; do not change any value and do not click.",
    page_describe:
      "Use when you need the name, role and context of one exact target id from the live snapshot.",
  },
  en: {
    page_plan:
      "Call this before answering anything about the current government page. It reads the live page and returns a short instruction with a target id. Speak only the returned sayEn text and never invent a target.",
    page_snapshot:
      "Use only when you need the raw redacted candidate list, or when page_plan says the page is not clear. Never ask the caller for details already visible on the page.",
    page_highlight:
      "Use when the caller asks where a control is. Highlight the exact target id from page_plan; do not change any value and do not click.",
    page_scroll:
      "Use before highlighting when the target may be off-screen. Scroll only; do not change any value and do not click.",
    page_describe:
      "Use when you need the name, role and context of one exact target id from the live snapshot.",
  },
  bn: {
    page_plan:
      "Call this before answering anything about the current government page. It reads the live page and returns a short instruction with a target id. Speak only the returned sayBn text and never invent a target.",
    page_snapshot:
      "Use only when you need the raw redacted candidate list, or when page_plan says the page is not clear. Never ask the caller for details already visible on the page.",
    page_highlight:
      "Use when the caller asks where a control is. Highlight the exact target id from page_plan; do not change any value and do not click.",
    page_scroll:
      "Use before highlighting when the target may be off-screen. Scroll only; do not change any value and do not click.",
    page_describe:
      "Use when you need the name, role and context of one exact target id from the live snapshot.",
  },
};

const sessionParamDescription =
  "Session id from the call context. Never ask the caller for it.";
const turnParamDescription =
  "Current Disha turn id from the last tool result. Omit it if there is none.";

function stringParam(description: string) {
  return { type: "string" as const, description };
}

function integerParam(description: string) {
  return { type: "integer" as const, description };
}

function buildFunctions(
  apiOrigin: string,
  language: PageToolLanguage,
): Record<PageToolName, CustomFunction> {
  return {
    page_plan: {
      name: "page_plan",
      description: descriptions[language].page_plan,
      pre_call_message: preCallMessages[language].page_plan,
      parameters: {
        type: "object",
        properties: {
          disha_session_id: stringParam(sessionParamDescription),
          turn_id: stringParam(turnParamDescription),
          language: stringParam("Plain Bolna language code: hi, en or bn."),
          hint: stringParam(
            "Short restatement of what the caller wants from this page.",
          ),
        },
        required: ["disha_session_id", "language", "hint"],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/plan`,
        param: {
          disha_session_id: "%(disha_session_id)s",
          turn_id: "%(turn_id)s",
          language: "%(language)s",
          hint: "%(hint)s",
        },
        headers: { "Content-Type": "application/json" },
      },
    },
    page_snapshot: {
      name: "page_snapshot",
      description: descriptions[language].page_snapshot,
      pre_call_message: preCallMessages[language].page_snapshot,
      parameters: {
        type: "object",
        properties: {
          disha_session_id: stringParam(sessionParamDescription),
          turn_id: stringParam(turnParamDescription),
          reason: stringParam("Why the live page must be read."),
          hint: stringParam("Short restatement of the requested control."),
        },
        required: ["disha_session_id", "reason"],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/snapshot`,
        param: {
          disha_session_id: "%(disha_session_id)s",
          turn_id: "%(turn_id)s",
          reason: "%(reason)s",
          hint: "%(hint)s",
        },
        headers: { "Content-Type": "application/json" },
      },
    },
    page_highlight: {
      name: "page_highlight",
      description: descriptions[language].page_highlight,
      pre_call_message: preCallMessages[language].page_highlight,
      parameters: {
        type: "object",
        properties: {
          disha_session_id: stringParam(sessionParamDescription),
          turn_id: stringParam(turnParamDescription),
          id: stringParam("Exact target id from the live plan or snapshot."),
          tooltip: stringParam("Exact on-screen label, never paraphrased."),
          lang: stringParam("Plain Bolna language code: hi, en or bn."),
          duration_ms: integerParam("Highlight duration in milliseconds."),
        },
        required: [
          "disha_session_id",
          "id",
          "tooltip",
          "lang",
          "duration_ms",
        ],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/highlight`,
        param: {
          disha_session_id: "%(disha_session_id)s",
          turn_id: "%(turn_id)s",
          id: "%(id)s",
          tooltip: "%(tooltip)s",
          lang: "%(lang)s",
          duration_ms: "%(duration_ms)i",
        },
        headers: { "Content-Type": "application/json" },
      },
    },
    page_scroll: {
      name: "page_scroll",
      description: descriptions[language].page_scroll,
      pre_call_message: preCallMessages[language].page_scroll,
      parameters: {
        type: "object",
        properties: {
          disha_session_id: stringParam(sessionParamDescription),
          turn_id: stringParam(turnParamDescription),
          id: stringParam("Exact target id from the live plan or snapshot."),
          block: stringParam("One of start, center, end or nearest."),
        },
        required: ["disha_session_id", "id", "block"],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/scroll`,
        param: {
          disha_session_id: "%(disha_session_id)s",
          turn_id: "%(turn_id)s",
          id: "%(id)s",
          block: "%(block)s",
        },
        headers: { "Content-Type": "application/json" },
      },
    },
    page_describe: {
      name: "page_describe",
      description: descriptions[language].page_describe,
      pre_call_message: preCallMessages[language].page_describe,
      parameters: {
        type: "object",
        properties: {
          disha_session_id: stringParam(sessionParamDescription),
          turn_id: stringParam(turnParamDescription),
          id: stringParam("Exact target id from the live plan or snapshot."),
        },
        required: ["disha_session_id", "id"],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/describe`,
        param: {
          disha_session_id: "%(disha_session_id)s",
          turn_id: "%(turn_id)s",
          id: "%(id)s",
        },
        headers: { "Content-Type": "application/json" },
      },
    },
  };
}

export interface PageToolset {
  tools: CustomFunction[];
  tools_params: Record<PageToolName, CustomFunctionValue>;
}

/**
 * Bolna's `api_tools.tools` is an array of full OpenAI-style function objects.
 * `api_tools.tools_params` is keyed by each function name and holds only the
 * execution config. This is the live POST /v2/agent shape confirmed after the
 * JSON-string form failed with HTTP 400 `string indices must be integers`.
 */
export function buildPageToolset(input: {
  apiOrigin: string;
  language: PageToolLanguage;
}): PageToolset {
  const apiOrigin = ToolApiOriginSchema.parse(input.apiOrigin).replace(
    /\/+$/,
    "",
  );
  const language = PageToolLanguageSchema.parse(input.language);
  const functions = buildFunctions(apiOrigin, language);

  return {
    tools: [
      functions.page_plan,
      functions.page_snapshot,
      functions.page_highlight,
      functions.page_scroll,
      functions.page_describe,
    ],
    tools_params: {
      page_plan: functions.page_plan.value,
      page_snapshot: functions.page_snapshot.value,
      page_highlight: functions.page_highlight.value,
      page_scroll: functions.page_scroll.value,
      page_describe: functions.page_describe.value,
    },
  };
}
