import { describe, expect, it } from "vitest";
import {
  FIXTURE_EVAL_RUNS,
  RECORDED_EVAL_SET,
  buildEvalReport,
} from "./evals";

describe("Step 16 eval set", () => {
  it("defines the ten recorded utterances without claiming audio files", () => {
    expect(RECORDED_EVAL_SET).toHaveLength(10);
    expect(RECORDED_EVAL_SET.map((item) => item.id)).toContain("hi-status-en-label");
    expect(RECORDED_EVAL_SET.map((item) => item.id)).toContain("hinglish-status");
    expect(RECORDED_EVAL_SET.map((item) => item.id)).toContain("en-status");
    expect(RECORDED_EVAL_SET.map((item) => item.id)).toContain("soft-noisy");
    expect(RECORDED_EVAL_SET.every((item) => item.audioFile === null)).toBe(true);
    expect(
      RECORDED_EVAL_SET.some((item) =>
        item.utterance.includes("wo button nahi dikh raha"),
      ),
    ).toBe(true);
  });

  it("builds a deterministic ten-run report with p50 and p95", () => {
    const report = buildEvalReport(FIXTURE_EVAL_RUNS);
    expect(report.runCount).toBe(10);
    expect(report.flowCompletionRate).toBe(0.9);
    expect(report.firstTryElementRate).toBe(0.9);
    expect(report.bargeInSuccessRate).toBe(1);
    expect(report.ackP50Ms).toBe(200);
    expect(report.answerP50Ms).toBe(1300);
    expect(report.answerP95Ms).toBe(1800);
    expect(report.sensitiveValueHits).toBe(0);
  });
});
