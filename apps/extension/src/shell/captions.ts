import type { PanelLanguage } from "./state";

/** Step 12: reduced captions are an explicit, approved scope decision. */
export const CAPTIONS_NOTICE: Record<PanelLanguage, string> = {
  hi: "लाइव कैप्शन उपलब्ध नहीं हैं। दिशा बोलकर पेज पर निर्देश हाइलाइट करती है; स्थिति के लिए वॉइस ऑर्ब देखें।",
  en: "Live captions are unavailable. Disha speaks and highlights the instruction on the page; use the voice orb for status.",
  bn: "লাইভ ক্যাপশন উপলব্ধ নেই। দিশা কথা বলে পেজে নির্দেশনা হাইলাইট করে; অবস্থার জন্য ভয়েস অর্ব ব্যবহার করুন।",
};
