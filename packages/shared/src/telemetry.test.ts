import { describe, expect, it } from "vitest";
import {
  TurnTraceEventSchema,
  meetsSlo,
  normalizeTurnTraceEvent,
  percentile,
  redactTraceDetail,
  summarizeTurnTraces,
  type TurnTraceEvent,
} from "./telemetry";

function event(overrides: Partial<TurnTraceEvent> = {}): TurnTraceEvent {
  return TurnTraceEventSchema.parse({
    event: "turn.trace",
    schemaVersion: 1,
    ts: "2026-11-30T09:00:00.000Z",
    disha_session_id: "disha-test",
    turnId: "turn-1",
    stage: "bridge",
    outcome: "success",
    source: "side-panel",
    durationMs: 100,
    detail: "live-snapshot-ok",
    ...overrides,
  });
}

describe("turn trace telemetry", () => {
  it("redacts URLs, emails and long numbers from trace detail", () => {
    const redacted = redactTraceDetail(
      "Open https://uidai.gov.in/status?aadhaar=123456789012 mail test@example.com code 987654",
    );
    expect(redacted).not.toContain("https://uidai.gov.in");
    expect(redacted).not.toContain("test@example.com");
    expect(redacted).not.toContain("123456789012");
    expect(redacted).not.toContain("987654");
  });

  it("normalises an untrusted trace event without throwing", () => {
    const parsed = normalizeTurnTraceEvent({
      event: "turn.trace",
      schemaVersion: 1,
      ts: "2026-11-30T09:00:00.000Z",
      disha_session_id: "disha-test",
      turnId: "turn-1",
      stage: "answer",
      outcome: "success",
      source: "side-panel",
      durationMs: 1200,
      detail: "uidai.gov.in/status?otp=123456",
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.detail).not.toContain("123456");
    expect(normalizeTurnTraceEvent({ event: "not-a-trace" })).toBeNull();
  });

  it("computes nearest-rank percentiles", () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([100, 200, 300, 400], 0.5)).toBe(200);
    expect(percentile([100, 200, 300, 400], 0.95)).toBe(400);
  });

  it("summarises per-turn SLOs from redacted events", () => {
    const summary = summarizeTurnTraces([
      event({ stage: "ack", durationMs: 200 }),
      event({ stage: "answer", durationMs: 1200, firstTry: true }),
      event({ stage: "answer", turnId: "turn-2", durationMs: 1800 }),
      event({ stage: "bridge", durationMs: 350 }),
      event({ stage: "interrupt", durationMs: 700 }),
      event({
        stage: "tool",
        method: "page_highlight",
        firstTry: true,
      }),
    ]);

    expect(summary.runCount).toBe(2);
    expect(summary.ackP50Ms).toBe(200);
    expect(summary.answerP50Ms).toBe(1200);
    expect(summary.answerP95Ms).toBe(1800);
    expect(summary.bridgeP95Ms).toBe(350);
    expect(summary.bargeInSuccessRate).toBe(1);
    expect(summary.firstTryRate).toBe(1);
    expect(summary.sensitiveValueHits).toBe(0);
    expect(meetsSlo(summary).answerP95).toBe(true);
  });

  it("counts reasoner and tool first-try outcomes but not bridge snapshots", () => {
    const summary = summarizeTurnTraces([
      event({ stage: "reasoner", firstTry: true }),
      event({ stage: "reasoner", turnId: "turn-2", firstTry: false }),
      event({ stage: "bridge", firstTry: true }),
    ]);
    expect(summary.firstTryRate).toBe(0.5);
  });
});
