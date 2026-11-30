import { z } from "zod";
import { percentile } from "./telemetry";

export const EvalCaseSchema = z
  .object({
    id: z.string().min(1).max(64),
    language: z.enum(["hi", "en", "bn", "hinglish"]),
    utterance: z.string().min(1).max(300),
    expectedTranscript: z.string().min(1).max(300),
    expectedLanguage: z.enum(["hi", "en", "bn", "hinglish"]),
    expectedIntent: z.string().min(1).max(200),
    expectedFirstElement: z.string().min(1).max(200),
    audioFile: z.string().max(240).nullable(),
    note: z.string().max(240).optional(),
  })
  .strict();

export type EvalCase = z.infer<typeof EvalCaseSchema>;

/**
 * Step 16 recorded-set manifest. Audio files are intentionally absent until the
 * user records the exact demo laptop/mic setup; this is not a claim of recorded
 * voice evidence.
 */
export const RECORDED_EVAL_SET: EvalCase[] = [
  {
    id: "hi-status-en-label",
    language: "hi",
    utterance: "मुझे Check Update Status ढूंढना है।",
    expectedTranscript: "मुझे Check Update Status ढूंढना है।",
    expectedLanguage: "hi",
    expectedIntent: "find Aadhaar update status",
    expectedFirstElement: "Check Update Status",
    audioFile: null,
    note: "Hindi request containing an English on-screen label.",
  },
  {
    id: "hi-address",
    language: "hi",
    utterance: "मेरा पता बदलना है, आगे क्या दिखेगा?",
    expectedTranscript: "मेरा पता बदलना है, आगे क्या दिखेगा?",
    expectedLanguage: "hi",
    expectedIntent: "start address update",
    expectedFirstElement: "Update Address",
    audioFile: null,
  },
  {
    id: "hi-mobile",
    language: "hi",
    utterance: "मोबाइल नंबर अपडेट के लिए कहाँ जाना है?",
    expectedTranscript: "मोबाइल नंबर अपडेट के लिए कहाँ जाना है?",
    expectedLanguage: "hi",
    expectedIntent: "start mobile number update",
    expectedFirstElement: "Update Mobile Number",
    audioFile: null,
  },
  {
    id: "hinglish-status",
    language: "hinglish",
    utterance: "Aadhaar status check kahan hai?",
    expectedTranscript: "Aadhaar status check kahan hai?",
    expectedLanguage: "hinglish",
    expectedIntent: "check Aadhaar update status",
    expectedFirstElement: "Check Update Status",
    audioFile: null,
  },
  {
    id: "hinglish-address",
    language: "hinglish",
    utterance: "Address update ka option dikhao.",
    expectedTranscript: "Address update ka option dikhao.",
    expectedLanguage: "hinglish",
    expectedIntent: "start address update",
    expectedFirstElement: "Update Address",
    audioFile: null,
  },
  {
    id: "hinglish-name",
    language: "hinglish",
    utterance: "Naam correction ke liye kya click karein?",
    expectedTranscript: "Naam correction ke liye kya click karein?",
    expectedLanguage: "hinglish",
    expectedIntent: "start name correction",
    expectedFirstElement: "Update Name",
    audioFile: null,
  },
  {
    id: "en-status",
    language: "en",
    utterance: "Where is the check update status option?",
    expectedTranscript: "Where is the check update status option?",
    expectedLanguage: "en",
    expectedIntent: "check Aadhaar update status",
    expectedFirstElement: "Check Update Status",
    audioFile: null,
  },
  {
    id: "en-address",
    language: "en",
    utterance: "I want to update my address on UIDAI.",
    expectedTranscript: "I want to update my address on UIDAI.",
    expectedLanguage: "en",
    expectedIntent: "start address update",
    expectedFirstElement: "Update Address",
    audioFile: null,
  },
  {
    id: "soft-noisy",
    language: "hi",
    utterance: "थोड़ा धीरे बोलिए, status वाला विकल्प कौन सा है?",
    expectedTranscript: "थोड़ा धीरे बोलिए, status वाला विकल्प कौन सा है?",
    expectedLanguage: "hi",
    expectedIntent: "check Aadhaar update status",
    expectedFirstElement: "Check Update Status",
    audioFile: null,
    note: "Soft/noisy delivery; record with the demo mic and fan noise.",
  },
  {
    id: "interrupt-hinglish",
    language: "hinglish",
    utterance: "रुको, wo button nahi dikh raha.",
    expectedTranscript: "रुको, wo button nahi dikh raha.",
    expectedLanguage: "hinglish",
    expectedIntent: "interrupt and reject current target",
    expectedFirstElement: "re-read live page",
    audioFile: null,
    note: "Interruption phrase; stop speech within one second.",
  },
].map((item) => EvalCaseSchema.parse(item));

export const EvalRunSchema = z
  .object({
    caseId: z.string().min(1).max(64),
    flowSuccess: z.boolean(),
    firstTryElement: z.boolean(),
    bargeInStopMs: z.number().finite().min(0).max(10_000).nullable(),
    ackMs: z.number().finite().min(0).max(10_000).nullable(),
    answerMs: z.number().finite().min(0).max(60_000).nullable(),
    transcriptErrorRate: z.number().finite().min(0).max(1),
    latinLabelPreserved: z.boolean(),
    languageCorrect: z.boolean(),
    sensitiveValueHits: z.number().int().min(0),
    note: z.string().max(240).optional(),
  })
  .strict();

export type EvalRun = z.infer<typeof EvalRunSchema>;

/** Fixture runs for deterministic Step 16 validation. These are not live results. */
export const FIXTURE_EVAL_RUNS: EvalRun[] = [
  { caseId: "hi-status-en-label", flowSuccess: true, firstTryElement: true, bargeInStopMs: null, ackMs: 120, answerMs: 900, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "hi-address", flowSuccess: true, firstTryElement: true, bargeInStopMs: null, ackMs: 140, answerMs: 1000, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "hi-mobile", flowSuccess: true, firstTryElement: true, bargeInStopMs: null, ackMs: 160, answerMs: 1100, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "hinglish-status", flowSuccess: true, firstTryElement: true, bargeInStopMs: null, ackMs: 180, answerMs: 1200, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "hinglish-address", flowSuccess: true, firstTryElement: true, bargeInStopMs: null, ackMs: 200, answerMs: 1300, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "hinglish-name", flowSuccess: true, firstTryElement: false, bargeInStopMs: null, ackMs: 220, answerMs: 1400, transcriptErrorRate: 0.1, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "en-status", flowSuccess: true, firstTryElement: true, bargeInStopMs: null, ackMs: 240, answerMs: 1500, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "en-address", flowSuccess: true, firstTryElement: true, bargeInStopMs: null, ackMs: 260, answerMs: 1600, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "soft-noisy", flowSuccess: false, firstTryElement: true, bargeInStopMs: null, ackMs: 280, answerMs: 1700, transcriptErrorRate: 0.2, latinLabelPreserved: false, languageCorrect: true, sensitiveValueHits: 0 },
  { caseId: "interrupt-hinglish", flowSuccess: true, firstTryElement: true, bargeInStopMs: 700, ackMs: 300, answerMs: 1800, transcriptErrorRate: 0, latinLabelPreserved: true, languageCorrect: true, sensitiveValueHits: 0 },
].map((item) => EvalRunSchema.parse(item));

export interface EvalReport {
  runCount: number;
  flowCompletionRate: number;
  firstTryElementRate: number;
  bargeInSuccessRate: number;
  ackP50Ms: number | null;
  answerP50Ms: number | null;
  answerP95Ms: number | null;
  meanTranscriptErrorRate: number;
  latinLabelPreservationRate: number;
  languageCorrectRate: number;
  sensitiveValueHits: number;
}

export function buildEvalReport(runs: EvalRun[]): EvalReport {
  const bargeInRuns = runs.filter((run) => run.bargeInStopMs !== null);
  const cleanBargeIns = bargeInRuns.filter(
    (run) => (run.bargeInStopMs as number) < 1000,
  );
  const ackValues = runs
    .map((run) => run.ackMs)
    .filter((value): value is number => value !== null);
  const answerValues = runs
    .map((run) => run.answerMs)
    .filter((value): value is number => value !== null);

  return {
    runCount: runs.length,
    flowCompletionRate:
      runs.length === 0
        ? 0
        : runs.filter((run) => run.flowSuccess).length / runs.length,
    firstTryElementRate:
      runs.length === 0
        ? 0
        : runs.filter((run) => run.firstTryElement).length / runs.length,
    bargeInSuccessRate:
      bargeInRuns.length === 0
        ? 0
        : cleanBargeIns.length / bargeInRuns.length,
    ackP50Ms: percentile(ackValues, 0.5),
    answerP50Ms: percentile(answerValues, 0.5),
    answerP95Ms: percentile(answerValues, 0.95),
    meanTranscriptErrorRate:
      runs.length === 0
        ? 0
        : runs.reduce((sum, run) => sum + run.transcriptErrorRate, 0) /
          runs.length,
    latinLabelPreservationRate:
      runs.length === 0
        ? 0
        : runs.filter((run) => run.latinLabelPreserved).length / runs.length,
    languageCorrectRate:
      runs.length === 0
        ? 0
        : runs.filter((run) => run.languageCorrect).length / runs.length,
    sensitiveValueHits: runs.reduce(
      (sum, run) => sum + run.sensitiveValueHits,
      0,
    ),
  };
}
