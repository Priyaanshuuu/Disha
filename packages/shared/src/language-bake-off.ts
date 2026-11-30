import { z } from "zod";

/** Step 14: Bengali is the chosen extra end-to-end language. */
export const STEP14_EXTRA_LANGUAGE = "bn" as const;

export const BakeOffUtteranceKindSchema = z.enum([
  "pure-hi",
  "hinglish",
  "english",
  "noisy",
  "soft",
  "bengali-smoke",
]);

export const BakeOffUtteranceSchema = z
  .object({
    id: z.string().regex(/^[a-z]\d{2}$/),
    kind: BakeOffUtteranceKindSchema,
    language: z.enum(["hi", "hinglish", "en", "bn"]),
    spoken: z.string().min(1),
    expectedTranscript: z.string().min(1),
    expectedLabels: z.array(z.string().min(1)).default([]),
    note: z.string().min(1),
  })
  .strict();

export type BakeOffUtterance = z.infer<typeof BakeOffUtteranceSchema>;

/** Same ten utterances are used for every STT candidate in the bake-off. */
export const BAKE_OFF_UTTERANCES: readonly BakeOffUtterance[] = z
  .array(BakeOffUtteranceSchema)
  .parse([
    {
      id: "u01",
      kind: "pure-hi",
      language: "hi",
      spoken: "मुझे आधार कार्ड की स्थिति देखनी है।",
      expectedTranscript: "मुझे आधार कार्ड की स्थिति देखनी है।",
      expectedLabels: ["आधार कार्ड"],
      note: "Pure Hindi; preserves the Aadhaar entity.",
    },
    {
      id: "u02",
      kind: "pure-hi",
      language: "hi",
      spoken: "पैन कार्ड के लिए आवेदन कहाँ है?",
      expectedTranscript: "पैन कार्ड के लिए आवेदन कहाँ है?",
      expectedLabels: ["पैन कार्ड"],
      note: "Pure Hindi; preserves the PAN entity.",
    },
    {
      id: "u03",
      kind: "pure-hi",
      language: "hi",
      spoken: "जन्म तिथि दर्ज करें वाला विकल्प दिखाइए।",
      expectedTranscript: "जन्म तिथि दर्ज करें वाला विकल्प दिखाइए।",
      expectedLabels: ["जन्म तिथि"],
      note: "Pure Hindi; form-field wording.",
    },
    {
      id: "u04",
      kind: "hinglish",
      language: "hinglish",
      spoken: "मुझे Link Aadhaar Status पर क्लिक करना है।",
      expectedTranscript: "मुझे Link Aadhaar Status पर क्लिक करना है।",
      expectedLabels: ["Link Aadhaar Status"],
      note: "Code-switching with a Latin-script button label.",
    },
    {
      id: "u05",
      kind: "hinglish",
      language: "hinglish",
      spoken: "Download Certificate वाला बटन कहाँ है?",
      expectedTranscript: "Download Certificate वाला बटन कहाँ है?",
      expectedLabels: ["Download Certificate"],
      note: "Code-switching with an exact English label.",
    },
    {
      id: "u06",
      kind: "hinglish",
      language: "hinglish",
      spoken: "PAN verification status check करना है।",
      expectedTranscript: "PAN verification status check करना है।",
      expectedLabels: ["PAN"],
      note: "Code-switching with an acronym.",
    },
    {
      id: "u07",
      kind: "english",
      language: "en",
      spoken: "Where can I check my Aadhaar status?",
      expectedTranscript: "Where can I check my Aadhaar status?",
      expectedLabels: ["Aadhaar"],
      note: "English baseline and entity preservation.",
    },
    {
      id: "u08",
      kind: "english",
      language: "en",
      spoken: "Show me the download certificate option.",
      expectedTranscript: "Show me the download certificate option.",
      expectedLabels: ["download certificate"],
      note: "English baseline latency.",
    },
    {
      id: "u09",
      kind: "noisy",
      language: "hi",
      spoken: "थोड़े शोर में: मुझे आधार स्टेटस दिखाइए।",
      expectedTranscript: "मुझे आधार स्टेटस दिखाइए।",
      expectedLabels: ["आधार स्टेटस"],
      note: "Noisy / overlapping-speech robustness.",
    },
    {
      id: "u10",
      kind: "soft",
      language: "en",
      spoken: "check pan status please",
      expectedTranscript: "check pan status please",
      expectedLabels: ["pan status"],
      note: "Soft-spoken endpointing and STT robustness.",
    },
  ]);

/** Extra Bengali smoke set for the Step 14 end-to-end language. */
export const BENGALI_SMOKE_UTTERANCES: readonly BakeOffUtterance[] = z
  .array(BakeOffUtteranceSchema)
  .parse([
    {
      id: "b01",
      kind: "bengali-smoke",
      language: "bn",
      spoken: "আমার আধার কার্ডের স্ট্যাটাস দেখতে চাই।",
      expectedTranscript: "আমার আধার কার্ডের স্ট্যাটাস দেখতে চাই।",
      expectedLabels: ["আধার"],
      note: "Bengali task request with an entity.",
    },
    {
      id: "b02",
      kind: "bengali-smoke",
      language: "bn",
      spoken: "Download Certificate অপশনটি কোথায়?",
      expectedTranscript: "Download Certificate অপশনটি কোথায়?",
      expectedLabels: ["Download Certificate"],
      note: "Bengali with an exact Latin-script label.",
    },
    {
      id: "b03",
      kind: "bengali-smoke",
      language: "bn",
      spoken: "প্যান কার্ড আবেদন কোথায় শুরু করব?",
      expectedTranscript: "প্যান কার্ড আবেদন কোথায় শুরু করব?",
      expectedLabels: ["প্যান"],
      note: "Bengali with a loanword entity.",
    },
  ]);

export const ALL_BAKE_OFF_UTTERANCES: readonly BakeOffUtterance[] = [
  ...BAKE_OFF_UTTERANCES,
  ...BENGALI_SMOKE_UTTERANCES,
];

export const BakeOffSttProviderSchema = z.enum([
  "soniox",
  "sarvam",
  "deepgram",
  "gemini",
  "other",
]);

export const LabelPreservationSchema = z.enum([
  "exact",
  "partial",
  "lost",
  "not-applicable",
]);

export const EndpointVerdictSchema = z.enum(["clean", "early", "late"]);

export const BakeOffTranscriptResultSchema = z
  .object({
    utteranceId: z.string().min(1),
    provider: BakeOffSttProviderSchema,
    transcript: z.string().min(1),
    firstPartialMs: z.number().int().nonnegative().optional(),
    finalMs: z.number().int().nonnegative(),
    endpointingMs: z.number().int().nonnegative().optional(),
    endpointVerdict: EndpointVerdictSchema,
    labelPreservation: LabelPreservationSchema,
  })
  .strict();

export type BakeOffTranscriptResult = z.infer<
  typeof BakeOffTranscriptResultSchema
>;

export const BakeOffTtsResultSchema = z
  .object({
    language: z.enum(["hi", "en", "bn", "ml", "od"]),
    model: z.enum(["bulbul:v4-flash", "bulbul:v3"]),
    voiceName: z.string().min(1),
    voiceId: z.string().min(1),
    naturalness: z.enum(["acceptable", "needs-work", "unusable"]),
    nativeSpeakerVerified: z.boolean(),
    note: z.string().min(1),
  })
  .strict();

export type BakeOffTtsResult = z.infer<typeof BakeOffTtsResultSchema>;

export const BakeOffEvidenceSchema = z
  .object({
    recordedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    recordedBy: z.string().min(1),
    stt: z.array(BakeOffTranscriptResultSchema).default([]),
    tts: z.array(BakeOffTtsResultSchema).default([]),
    notes: z.string().default(""),
  })
  .strict();

export type BakeOffEvidence = z.infer<typeof BakeOffEvidenceSchema>;

function normalize(value: string): string {
  return value
    .toLocaleLowerCase("en")
    .trim()
    .replace(/[.,!?;:|]+/gu, "")
    .replace(/\s+/gu, " ");
}

function tokens(value: string): string[] {
  return normalize(value).split(" ").filter(Boolean);
}

function tokenAccuracy(expected: string, actual: string): number {
  const expectedTokens = tokens(expected);
  if (expectedTokens.length === 0) {
    return actual.trim() === "" ? 1 : 0;
  }
  const actualSet = new Set(tokens(actual));
  const matched = expectedTokens.filter((token) => actualSet.has(token)).length;
  return matched / expectedTokens.length;
}

function labelScore(expectedLabels: string[], actual: string): number {
  if (expectedLabels.length === 0) {
    return 1;
  }
  const actualText = normalize(actual);
  const matched = expectedLabels.filter((label) =>
    actualText.includes(normalize(label)),
  ).length;
  return matched / expectedLabels.length;
}

export interface TranscriptSampleScore {
  utteranceId: string;
  exact: boolean;
  labelScore: number;
  tokenAccuracy: number;
  endpointClean: boolean;
  pass: boolean;
}

export function scoreTranscriptSample(
  utterance: BakeOffUtterance,
  result: BakeOffTranscriptResult,
): TranscriptSampleScore {
  const exact =
    normalize(result.transcript) === normalize(utterance.expectedTranscript);
  const labels = labelScore(utterance.expectedLabels, result.transcript);
  const accuracy = tokenAccuracy(
    utterance.expectedTranscript,
    result.transcript,
  );
  const endpointClean = result.endpointVerdict === "clean";
  return {
    utteranceId: utterance.id,
    exact,
    labelScore: labels,
    tokenAccuracy: accuracy,
    endpointClean,
    pass: exact && labels === 1 && endpointClean,
  };
}

/** Produces the human-readable table required by `Docs/steps.md`. */
export function buildFidelityTable(evidence: BakeOffEvidence): string {
  const lines = [
    "| Utterance | Provider | Exact | Labels | Tokens | Endpoint | Final ms |",
    "|---|---|---:|---:|---:|---|---:|",
  ];
  const byId = new Map(
    ALL_BAKE_OFF_UTTERANCES.map((utterance) => [utterance.id, utterance]),
  );
  for (const result of evidence.stt) {
    const utterance = byId.get(result.utteranceId);
    if (!utterance) {
      continue;
    }
    const score = scoreTranscriptSample(utterance, result);
    lines.push(
      `| ${utterance.id} (${utterance.language}) | ${result.provider} | ${score.exact ? "yes" : "no"} | ${(score.labelScore * 100).toFixed(0)}% | ${(score.tokenAccuracy * 100).toFixed(0)}% | ${score.endpointClean ? "clean" : result.endpointVerdict} | ${result.finalMs} |`,
    );
  }
  if (evidence.stt.length === 0) {
    lines.push("| _no recorded samples yet_ | — | — | — | — | — | — |");
  }
  return lines.join("\n");
}

/** Produces the TTS checklist required by `Docs/steps.md`. */
export function buildTtsTable(evidence: BakeOffEvidence): string {
  const lines = [
    "| Language | Model | Voice | Naturalness | Native verified |",
    "|---|---|---|---|---|",
  ];
  for (const result of evidence.tts) {
    lines.push(
      `| ${result.language} | ${result.model} | ${result.voiceName} (${result.voiceId}) | ${result.naturalness} | ${result.nativeSpeakerVerified ? "yes" : "no"} |`,
    );
  }
  if (evidence.tts.length === 0) {
    lines.push("| _no recorded samples yet_ | — | — | — | — |");
  }
  return lines.join("\n");
}
