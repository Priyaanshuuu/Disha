import type { PanelState } from "./protocol";

export type PanelLanguage = "hi" | "en" | "bn";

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

const COPY: Record<PanelState, Record<PanelLanguage, PanelCopy>> = {
  idle: {
    hi: { title: "तैयार हूँ", detail: "पेज खोलें और दिशा से पूछें।" },
    en: { title: "Ready", detail: "Open a page and ask Disha." },
    bn: { title: "প্রস্তুত", detail: "একটি পেজ খুলে দিশাকে জিজ্ঞাসা করুন।" },
  },
  connecting: {
    hi: { title: "कनेक्ट हो रही हूँ", detail: "कॉल शुरू हो रही है।" },
    en: { title: "Connecting", detail: "Starting the voice call." },
    bn: { title: "সংযোগ করছি", detail: "ভয়েস কল শুরু হচ্ছে।" },
  },
  ringing: {
    hi: { title: "कॉल बज रही है", detail: "दिशा कॉल उठा रही है।" },
    en: { title: "Ringing", detail: "Disha is answering the call." },
    bn: { title: "কল বাজছে", detail: "দিশা কলটি গ্রহণ করছে।" },
  },
  listening: {
    hi: { title: "सुन रही हूँ", detail: "आपकी बात सुनने के लिए माइक चालू है।" },
    en: { title: "Listening", detail: "The microphone is on for your question." },
    bn: { title: "শুনছি", detail: "আপনার প্রশ্নের জন্য মাইক চালু আছে।" },
  },
  thinking: {
    hi: { title: "सोच रही हूँ", detail: "पेज देखकर सही कदम ढूँढ रही हूँ।" },
    en: { title: "Thinking", detail: "Checking the page to find the right step." },
    bn: { title: "ভাবছি", detail: "পেজ দেখে সঠিক পদক্ষেপ খুঁজছি।" },
  },
  speaking: {
    hi: { title: "बता रही हूँ", detail: "निर्देश बोलकर दिखा रही हूँ।" },
    en: { title: "Speaking", detail: "Guiding you aloud and showing the target." },
    bn: { title: "বলছি", detail: "নির্দেশনা বলে এবং লক্ষ্য দেখাচ্ছি।" },
  },
  ended: {
    hi: { title: "कॉल समाप्त", detail: "दूसरी कॉल शुरू करने के लिए तैयार हूँ।" },
    en: { title: "Call ended", detail: "Ready to start another call." },
    bn: { title: "কল শেষ", detail: "অন্য কল শুরু করতে প্রস্তুত।" },
  },
  error: {
    hi: { title: "कुछ गड़बड़ हुई", detail: "फिर से कोशिश करें या टाइप करें।" },
    en: { title: "Something went wrong", detail: "Try again or type instead." },
    bn: { title: "কিছু ভুল হয়েছে", detail: "আবার চেষ্টা করুন বা টাইপ করুন।" },
  },
  "text-only": {
    hi: { title: "टाइप मोड", detail: "आपका लिखा हुआ सुरक्षित रूप से दिखेगा।" },
    en: { title: "Text mode", detail: "Your typed message stays in this panel." },
    bn: { title: "টাইপ মোড", detail: "আপনার লেখা এই প্যানেলেই থাকবে।" },
  },
};

export function panelStateCopy(
  state: PanelState,
  language: PanelLanguage,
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
