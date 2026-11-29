import { z } from "zod";
import type { CustomFunction, CustomFunctionValue } from "@disha/shared";

export const PageToolLanguageSchema = z.enum(["hi", "en"]);
export type PageToolLanguage = z.infer<typeof PageToolLanguageSchema>;

export const PageToolNameSchema = z.enum([
  "page_read",
  "page_highlight",
  "page_activate",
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
    page_read: "एक सेकंड, मैं मौजूदा पेज पढ़ रहा हूँ।",
    page_highlight: "मैं वह विकल्प पेज पर दिखा रहा हूँ।",
    page_activate: "मैं चयनित विकल्प दबा रहा हूँ।",
  },
  en: {
    page_read: "One moment, let me read the current page.",
    page_highlight: "I am highlighting that option on the page.",
    page_activate: "I am pressing the selected option.",
  },
};

const descriptions: Record<PageToolLanguage, Record<PageToolName, string>> = {
  hi: {
    page_read:
      "Use before answering anything about the current government page. Read the live page; never ask the caller for details that are already visible.",
    page_highlight:
      "Use when the caller asks where a control is. Highlight the page element and do not change any value.",
    page_activate:
      "Use only after the caller explicitly confirms the exact on-screen label. Never use for OTP, password, payment, delete or final submit controls.",
  },
  en: {
    page_read:
      "Use before answering anything about the current government page. Read the live page; never ask the caller for details that are already visible.",
    page_highlight:
      "Use when the caller asks where a control is. Highlight the page element and do not change any value.",
    page_activate:
      "Use only after the caller explicitly confirms the exact on-screen label. Never use for OTP, password, payment, delete or final submit controls.",
  },
};

function makeStringParameter(description: string) {
  return { type: "string" as const, description };
}

function buildFunctions(
  apiOrigin: string,
  language: PageToolLanguage,
): Record<PageToolName, CustomFunction> {
  return {
    page_read: {
      name: "page_read",
      description: descriptions[language].page_read,
      pre_call_message: preCallMessages[language].page_read,
      parameters: {
        type: "object",
        properties: {
          language: makeStringParameter("Plain Bolna language code: hi or en."),
          turn_id: makeStringParameter("Current Disha turn id."),
          hint: makeStringParameter(
            "Short restatement of what the caller wants from the page.",
          ),
        },
        required: ["language", "turn_id", "hint"],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/read`,
        param: {
          language: "%(language)s",
          turn_id: "%(turn_id)s",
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
          language: makeStringParameter("Plain Bolna language code: hi or en."),
          turn_id: makeStringParameter("Current Disha turn id."),
          disha_id: makeStringParameter(
            "Exact data-disha-id from the redacted live snapshot.",
          ),
        },
        required: ["language", "turn_id", "disha_id"],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/highlight`,
        param: {
          language: "%(language)s",
          turn_id: "%(turn_id)s",
          disha_id: "%(disha_id)s",
        },
        headers: { "Content-Type": "application/json" },
      },
    },
    page_activate: {
      name: "page_activate",
      description: descriptions[language].page_activate,
      pre_call_message: preCallMessages[language].page_activate,
      parameters: {
        type: "object",
        properties: {
          language: makeStringParameter("Plain Bolna language code: hi or en."),
          turn_id: makeStringParameter("Current Disha turn id."),
          disha_id: makeStringParameter(
            "Exact data-disha-id from the redacted live snapshot.",
          ),
          confirmation: {
            type: "boolean",
            description:
              "Must be true only after the caller explicitly confirms this exact control.",
          },
        },
        required: ["language", "turn_id", "disha_id", "confirmation"],
      },
      key: "custom_task",
      value: {
        method: "POST",
        url: `${apiOrigin}/api/page/activate`,
        param: {
          language: "%(language)s",
          turn_id: "%(turn_id)s",
          disha_id: "%(disha_id)s",
          confirmation: "%(confirmation)s",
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
      functions.page_read,
      functions.page_highlight,
      functions.page_activate,
    ],
    tools_params: {
      page_read: functions.page_read.value,
      page_highlight: functions.page_highlight.value,
      page_activate: functions.page_activate.value,
    },
  };
}
