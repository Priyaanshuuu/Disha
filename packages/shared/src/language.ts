import { z } from "zod";

export const LanguageCapabilitySchema = z
  .object({
    code: z.string().min(1),
    label: z.string().min(1),
    sttProvider: z.enum(["soniox", "sarvam", "other", "none"]),
    sttVerified: z.boolean(),
    ttsProvider: z.enum([
      "bulbul-v4-flash",
      "bulbul-v3",
      "other",
      "none",
    ]),
    ttsSpeaker: z.string().optional(),
    endpointingProfile: z.enum(["fast", "standard", "patient"]).optional(),
    verifiedByNativeSpeaker: z.boolean(),
    codeMixingVerifiedByNativeSpeaker: z.boolean().optional(),
    captionsOnly: z.boolean(),
    bakeOffStatus: z.enum(["deep-tested", "smoke-test", "pending"]),
  })
  .strict();

export type LanguageCapability = z.infer<typeof LanguageCapabilitySchema>;

/** Verified from Bolna's Sarvam transcriber docs on 29 Nov 2026. */
export const SARVAM_BOLNA_STT_LANGUAGES = [
  "en",
  "hi",
  "bn",
  "ta",
  "te",
  "gu",
  "kn",
  "ml",
  "mr",
  "pa",
  "od",
  "as",
] as const;

/** Sarvam supports these on its own API, but Bolna rejects them for saaras:v3/v4. */
export const SARVAM_UNSUPPORTED_ON_BOLNA = [
  "ur",
  "ne",
  "kok",
  "ks",
  "sd",
  "sa",
  "sat",
  "mni",
  "brx",
  "mai",
  "doi",
] as const;

/** Verified from Bolna's Sarvam voice docs on 29 Nov 2026. */
export const BULBUL_V4_FLASH_LANGUAGES = [
  "en",
  "hi",
  "bn",
  "ta",
  "te",
  "gu",
  "kn",
  "mr",
  "pa",
] as const;

export const BULBUL_V3_LANGUAGES = [
  "en",
  "hi",
  "bn",
  "ta",
  "te",
  "gu",
  "kn",
  "ml",
  "mr",
  "pa",
  "od",
] as const;

export const UserListeningVerdictSchema = z
  .object({
    source: z.literal("user listening verdict"),
    listenedVia: z.literal("Sarvam call agent"),
    recordedAt: z.literal("2026-11-29"),
    languages: z.array(z.enum(["hi", "en", "hinglish"])).min(1),
    outcome: z.literal("acceptable for demo"),
    note: z.string().min(1),
  })
  .strict();

export type UserListeningVerdict = z.infer<typeof UserListeningVerdictSchema>;

/**
 * Human listening evidence supplied by the user on 29 Nov 2026 after talking
 * to a Sarvam call agent. This is provider-level evidence, not a test of our
 * final Bolna agent configuration or catalog voice IDs.
 */
export const USER_LISTENING_VERDICT: UserListeningVerdict =
  UserListeningVerdictSchema.parse({
    source: "user listening verdict",
    listenedVia: "Sarvam call agent",
    recordedAt: "2026-11-29",
    languages: ["hi", "en", "hinglish"],
    outcome: "acceptable for demo",
    note: "User reports the voice is pretty good for Hindi, English and Hinglish.",
  });

const languageLabels: Record<string, string> = {
  en: "English (India)",
  hi: "हिन्दी / Hinglish",
  bn: "বাংলা",
  ta: "தமிழ்",
  te: "తెలుగు",
  gu: "ગુજરાતી",
  kn: "ಕನ್ನಡ",
  ml: "മലയാളം",
  mr: "मराठी",
  pa: "ਪੰਜਾਬੀ",
  od: "ଓଡ଼ିଆ",
  as: "অসমীয়া",
  ur: "اردو",
  ne: "नेपाली",
  kok: "कोंकणी",
  ks: "काश्मीरी",
  sd: "सिंधी",
  sa: "संस्कृत",
  sat: "संताली",
  mni: "মণিপুরী",
  brx: "बोड़ो",
  mai: "मैथिली",
  doi: "डोगरी",
};

const primarySttProvider = (code: string): LanguageCapability["sttProvider"] => {
  if (code === "hi" || code === "en") {
    return "soniox";
  }
  if ((SARVAM_BOLNA_STT_LANGUAGES as readonly string[]).includes(code)) {
    return "sarvam";
  }
  return "none";
};

const ttsProviderFor = (code: string): LanguageCapability["ttsProvider"] => {
  if ((BULBUL_V4_FLASH_LANGUAGES as readonly string[]).includes(code)) {
    return "bulbul-v4-flash";
  }
  if ((BULBUL_V3_LANGUAGES as readonly string[]).includes(code)) {
    return "bulbul-v3";
  }
  return "none";
};

const allCodes = Array.from(
  new Set([
    ...SARVAM_BOLNA_STT_LANGUAGES,
    ...SARVAM_UNSUPPORTED_ON_BOLNA,
    ...BULBUL_V3_LANGUAGES,
  ]),
);

const capabilities: readonly LanguageCapability[] = allCodes.map((code) => {
  const ttsProvider = ttsProviderFor(code);
  return {
    code,
    label: languageLabels[code] ?? code,
    sttProvider: primarySttProvider(code),
    sttVerified:
      (SARVAM_BOLNA_STT_LANGUAGES as readonly string[]).includes(code) ||
      code === "hi" ||
      code === "en",
    ttsProvider,
    endpointingProfile: code === "hi" ? "patient" : "standard",
    verifiedByNativeSpeaker: code === "hi" || code === "en",
    codeMixingVerifiedByNativeSpeaker: code === "hi",
    captionsOnly: ttsProvider === "none",
    bakeOffStatus:
      code === "hi" || code === "en"
        ? "deep-tested"
        : code === "bn"
          ? "smoke-test"
          : "pending",
  };
});

export const LANGUAGE_CAPABILITIES: readonly LanguageCapability[] =
  z.array(LanguageCapabilitySchema).parse(capabilities);

export const LANGUAGES_WITH_VOICE = new Set(
  LANGUAGE_CAPABILITIES.filter((language) => !language.captionsOnly).map(
    (language) => language.code,
  ),
);

export function getLanguageCapability(code: string): LanguageCapability {
  const exact = LANGUAGE_CAPABILITIES.find((language) => language.code === code);
  if (exact) {
    return exact;
  }

  return {
    code,
    label: languageLabels[code] ?? code,
    sttProvider: "none",
    sttVerified: false,
    ttsProvider: "none",
    verifiedByNativeSpeaker: false,
    codeMixingVerifiedByNativeSpeaker: false,
    captionsOnly: true,
    bakeOffStatus: "pending",
  };
}

export function supportsVoice(code: string): boolean {
  return getLanguageCapability(code).captionsOnly === false;
}

export function isSarvamSttLanguageOnBolna(code: string): boolean {
  return (SARVAM_BOLNA_STT_LANGUAGES as readonly string[]).includes(code);
}

export function getTtsModel(
  code: string,
): "bulbul:v4-flash" | "bulbul:v3" | null {
  const provider = getLanguageCapability(code).ttsProvider;
  if (provider === "bulbul-v4-flash") {
    return "bulbul:v4-flash";
  }
  if (provider === "bulbul-v3") {
    return "bulbul:v3";
  }
  return null;
}

export const PROVIDER_NOTES = {
  soniox:
    "Primary STT for Hindi, English and Hinglish; stt-rt-v6 is the newest Bolna model with per-token language IDs.",
  sarvamSaarasV4:
    "Bolna exposes 12 STT codes: en, hi, bn, ta, te, gu, kn, ml, mr, pa, od, as. Other Saaras languages fail agent creation.",
  bulbulV4Flash:
    "TTS for en, hi, bn, ta, te, gu, kn, mr, pa. Voice IDs are model-specific and must be resolved from the live voice catalog.",
  bulbulV3:
    "TTS for all 11 Bulbul languages; required for ml and od. The same 16 speaker IDs work across languages.",
  otherBolna:
    "Use only as a fallback after provider verification; otherwise degrade to captions.",
  nativeVerification:
    "User listening verdict on 29 Nov 2026 from a Sarvam call agent: Hindi, English and Hinglish acceptable for demo. This is provider-level evidence, not a final Bolna agent/voice ID check.",
} as const;
