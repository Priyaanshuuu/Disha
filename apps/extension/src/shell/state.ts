import type { PanelState } from "./protocol";

export type PanelLanguage = "hi" | "en";

export type CallPanelState =
  | "idle"
  | "connecting"
  | "ringing"
  | "active";

export type PanelAction =
  | { type: "voice:start" }
  | { type: "voice:stop" }
  | { type: "call-state"; state: CallPanelState }
  | { type: "call-end" }
  | { type: "interrupt" }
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
  connecting: {
    hi: { title: "कनेक्ट हो रही हूँ", detail: "कॉल शुरू हो रही है।" },
    en: { title: "Connecting", detail: "Starting the voice call." },
  },
  ringing: {
    hi: { title: "कॉल बज रही है", detail: "दिशा कॉल उठा रही है।" },
    en: { title: "Ringing", detail: "Disha is answering the call." },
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
  ended: {
    hi: { title: "कॉल समाप्त", detail: "दूसरी कॉल शुरू करने के लिए तैयार हूँ।" },
    en: { title: "Call ended", detail: "Ready to start another call." },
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
    case "call-state":
      if (action.state === "connecting") {
        return "connecting";
      }
      if (action.state === "ringing") {
        return "ringing";
      }
      return action.state === "active" ? "listening" : "idle";
    case "call-end":
      return "ended";
    case "interrupt":
      return "listening";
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
