import type { PanelLanguage } from "./state";

/**
 * Step 17: shown before mic consent. The English copy matches the approved
 * first-run consent text in Docs/03 A2 verbatim.
 */
export const PRIVACY_DISCLOSURE: Record<PanelLanguage, string> = {
  hi: "Disha aapke page ko padhkar guide karti hai. Yeh password, OTP, Aadhaar ya PAN fields nahi padhti aur kuch submit nahi karti.",
  en: "Disha reads the page you are on to guide you. It never reads password, OTP, Aadhaar or PAN fields, and it never submits anything.",
  bn: "Disha apnar page pore guide kore. Eta password, OTP, Aadhaar ba PAN field pore na ebong kichu submit kore na.",
};

/** Honest voice fallback copy; captions limitations stay in `captions.ts`. */
export const VOICE_LIMIT_NOTICE: Record<PanelLanguage, string> = {
  hi: "Voice sirf mic permission aur active Disha voice session ke saath kaam karta hai. Agar audio block ho, to type karein.",
  en: "Voice works only with microphone permission and an active Disha voice session. If audio is blocked, type below.",
  bn: "Voice shudhu mic permission ebong active Disha voice session er sathe kaj kore. Audio block hole type korun.",
};
