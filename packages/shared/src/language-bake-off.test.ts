import { describe, expect, it } from "vitest";
import {
  ALL_BAKE_OFF_UTTERANCES,
  BAKE_OFF_UTTERANCES,
  BENGALI_SMOKE_UTTERANCES,
  BakeOffEvidenceSchema,
  STEP14_EXTRA_LANGUAGE,
  buildFidelityTable,
  buildTtsTable,
  scoreTranscriptSample,
} from "./language-bake-off";

describe("Step 14 bake-off fixtures", () => {
  it("selects Bengali as the extra end-to-end language", () => {
    expect(STEP14_EXTRA_LANGUAGE).toBe("bn");
    expect(BENGALI_SMOKE_UTTERANCES).toHaveLength(3);
    expect(
      BENGALI_SMOKE_UTTERANCES.every((utterance) => utterance.language === "bn"),
    ).toBe(true);
  });

  it("fixes the same ten utterances for every STT candidate", () => {
    expect(BAKE_OFF_UTTERANCES).toHaveLength(10);
    expect(new Set(BAKE_OFF_UTTERANCES.map((utterance) => utterance.id)).size).toBe(
      10,
    );
    expect(
      BAKE_OFF_UTTERANCES.filter((utterance) => utterance.kind === "pure-hi"),
    ).toHaveLength(3);
    expect(
      BAKE_OFF_UTTERANCES.filter((utterance) => utterance.kind === "hinglish"),
    ).toHaveLength(3);
    expect(
      BAKE_OFF_UTTERANCES.filter((utterance) => utterance.kind === "english"),
    ).toHaveLength(2);
    expect(
      BAKE_OFF_UTTERANCES.filter((utterance) =>
        ["noisy", "soft"].includes(utterance.kind),
      ),
    ).toHaveLength(2);
    expect(ALL_BAKE_OFF_UTTERANCES).toHaveLength(13);
  });
});

describe("scoreTranscriptSample", () => {
  it("passes an exact transcript with preserved labels and clean endpointing", () => {
    const utterance = BAKE_OFF_UTTERANCES[3]!;
    const score = scoreTranscriptSample(utterance, {
      utteranceId: utterance.id,
      provider: "soniox",
      transcript: utterance.expectedTranscript,
      finalMs: 710,
      endpointVerdict: "clean",
      labelPreservation: "exact",
    });

    expect(score).toMatchObject({
      exact: true,
      labelScore: 1,
      tokenAccuracy: 1,
      endpointClean: true,
      pass: true,
    });
  });

  it("fails a transcript that loses an exact on-screen label", () => {
    const utterance = BAKE_OFF_UTTERANCES[4]!;
    const score = scoreTranscriptSample(utterance, {
      utteranceId: utterance.id,
      provider: "sarvam",
      transcript: "डाउनलोड सर्टिफिकेट वाला बटन कहाँ है?",
      finalMs: 820,
      endpointVerdict: "clean",
      labelPreservation: "lost",
    });

    expect(score.exact).toBe(false);
    expect(score.labelScore).toBe(0);
    expect(score.tokenAccuracy).toBeLessThan(1);
    expect(score.pass).toBe(false);
  });

  it("fails clean text when endpointing cut the utterance early", () => {
    const utterance = BAKE_OFF_UTTERANCES[9]!;
    const score = scoreTranscriptSample(utterance, {
      utteranceId: utterance.id,
      provider: "soniox",
      transcript: utterance.expectedTranscript,
      finalMs: 300,
      endpointVerdict: "early",
      labelPreservation: "exact",
    });

    expect(score.exact).toBe(true);
    expect(score.endpointClean).toBe(false);
    expect(score.pass).toBe(false);
  });
});

describe("bake-off tables", () => {
  it("does not invent live results", () => {
    const evidence = BakeOffEvidenceSchema.parse({
      recordedAt: "2026-11-30",
      recordedBy: "test",
    });

    expect(buildFidelityTable(evidence)).toContain("no recorded samples yet");
    expect(buildTtsTable(evidence)).toContain("no recorded samples yet");
  });

  it("renders supplied results as a fidelity table", () => {
    const evidence = BakeOffEvidenceSchema.parse({
      recordedAt: "2026-11-30",
      recordedBy: "test",
      stt: [
        {
          utteranceId: "u07",
          provider: "soniox",
          transcript: "Where can I check my Aadhaar status?",
          finalMs: 700,
          endpointVerdict: "clean",
          labelPreservation: "exact",
        },
      ],
      tts: [
        {
          language: "bn",
          model: "bulbul:v4-flash",
          voiceName: "Test voice",
          voiceId: "test_voice",
          naturalness: "acceptable",
          nativeSpeakerVerified: false,
          note: "pending native check",
        },
      ],
    });

    expect(buildFidelityTable(evidence)).toContain("u07 (en)");
    expect(buildFidelityTable(evidence)).toContain("| 700 |");
    expect(buildTtsTable(evidence)).toContain("bn");
    expect(buildTtsTable(evidence)).toContain("test_voice");
  });
});
