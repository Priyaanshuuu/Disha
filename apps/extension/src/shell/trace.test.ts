import { describe, expect, it, vi } from "vitest";
import { createTraceEvent, createTraceSink } from "./trace";

describe("side-panel trace", () => {
  it("creates a schema-valid redacted event", () => {
    const event = createTraceEvent({
      sessionId: "disha-test",
      stage: "bridge",
      outcome: "success",
      source: "side-panel",
      detail: "live-snapshot-ok",
      turnId: "turn-1",
      durationMs: 125,
    });
    expect(event).toMatchObject({
      event: "turn.trace",
      schemaVersion: 1,
      disha_session_id: "disha-test",
      stage: "bridge",
      outcome: "success",
      turnId: "turn-1",
      durationMs: 125,
    });
    expect(JSON.stringify(event)).not.toContain("transcript");
  });

  it("redacts sensitive details before leaving the panel", () => {
    const event = createTraceEvent({
      sessionId: "disha-test",
      stage: "fallback",
      outcome: "failure",
      source: "side-panel",
      detail: "open https://uidai.gov.in/status?otp=123456 mail test@example.com",
    });
    expect(event.detail).not.toContain("uidai.gov.in");
    expect(event.detail).not.toContain("123456");
    expect(event.detail).not.toContain("test@example.com");
  });

  it("posts trace events to the Next trace route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    const sink = createTraceSink("http://localhost:3000/", fetchMock);
    const event = sink.emit({
      sessionId: "disha-test",
      stage: "interrupt",
      outcome: "success",
      source: "side-panel",
      detail: "local-mic-barge-in",
      durationMs: 700,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:3000/api/trace");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual(event);
  });
});
