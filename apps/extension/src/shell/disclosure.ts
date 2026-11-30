import type { PanelLanguage } from "./state";

/**
 * Step 17: shown before mic consent. The English copy matches the approved
 * first-run consent text in Docs/03 §2 verbatim.
 */
export const PRIVACY_DISCLOSURE: Record<PanelLanguage, string> = {
  hi: "दिशा आपकी मार्गदर्शन के लिए आपके मौजूदा पेज को पढ़ती है। वह पासवर्ड, OTP, आधार या PAN फ़ील्ड नहीं पढ़ती और कुछ जमा नहीं करती।",
  en: "Disha reads the page you are on to guide you. It never reads password, OTP, Aadhaar or PAN fields, and it never submits anything.",
  bn: "দিশা আপনার বর্তমান পেজ পড়ে পথ দেখায়। এটি পাসওয়ার্ড, OTP, আধার বা PAN ক্ষেত্র পড়ে না এবং কিছু জমা করে না।",
};

/** Honest voice fallback copy; captions limitations stay in `captions.ts`. */
export const VOICE_LIMIT_NOTICE: Record<PanelLanguage, string> = {
  hi: "आवाज़ तभी काम करेगी जब माइक अनुमति और Bolna सत्र उपलब्ध हों। ऑडियो ब्लॉक होने पर नीचे टाइप करें या वॉइस ऑर्ब की स्थिति देखें।",
  en: "Voice works only with microphone permission and a live Bolna session. If audio is blocked, type below or use the voice orb for status.",
  bn: "কণ্ঠ তখনই কাজ করবে যখন মাইক অনুমতি ও Bolna সেশন উপলব্ধ থাকবে। অডিও ব্লক হলে নিচে টাইপ করুন বা ভয়েস অর্ব দেখুন।",
};
