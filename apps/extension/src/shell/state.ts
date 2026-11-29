import type { PanelState } from "./protocol";

export type PanelAction =
  | { type: "voice:start" }
  | { type: "voice:stop" }
  | { type: "think" }
  | { type: "speak" }
  | { type: "error" }
  | { type: "text" }
  | { type: "reset" };

export interface PanelCopy {
  title: string;
  detail: string;
}

const COPY: Record<PanelState, { hi: PanelCopy; en: PanelCopy }> = {
  idle: {
    hi: { title: "तैयार हूँ", detail: "पेज खोलें और दिशा से पूछें।" },
    en: { title: "Ready", detail: "Open a page and ask Disha." },
  },
  listening: {
    hi: { title: "सुन रही हूँ", detail: "आपकी बात सुनने के लिए माइक चालू है।" },
    en: { title: "Listening", detail: "The microphone is on for your question." },
  },
  thinking: {
    hi: { title: "सोच रही हूँ", detail: "पेज देखकर सही कदम ढूँढ रही हूँ।" },
    en: { title: "Thinking", detail: "Checking the page to find the right step." },
  },
  speaking: {
    hi: { title: "बता रही हूँ", detail: "निर्देश बोलकर दिखा रही हूँ।" },
    en: { title: "Speaking", detail: "Guiding you aloud and showing the target." },
  },
  error: {
    hi: { title: "कुछ गड़बड़ हुई", detail: "फिर से कोशिश करें या टाइप करें।" },
    en: { title: "Something went wrong", detail: "Try again or type instead." },
  },
  "text-only": {
    hi: { title: "टाइप मोड", detail: "आपका लिखा हुआ सुरक्षित रूप से दिखेगा।" },
    en: { title: "Text mode", detail: "Your typed message stays in this panel." },
  },
};

export function panelStateCopy(
  state: PanelState,
  language: "hi" | "en",
): PanelCopy {
  return COPY[state][language];
}

export function panelStateReducer(
  state: PanelState,
  action: PanelAction,
): PanelState {
  switch (action.type) {
    case "voice:start":
      return "listening";
    case "voice:stop":
      return "idle";
    case "think":
      return "thinking";
    case "speak":
      return "speaking";
    case "error":
      return "error";
    case "text":
      return "text-only";
    case "reset":
      return "idle";
  }
}
