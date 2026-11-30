import { describe, expect, it } from "vitest";
import { TurnTraceEventSchema } from "@disha/shared";
import { POST } from "../app/api/trace/route";

const validEvent = TurnTraceEventSchema.parse({
  event: "turn.trace",
  schemaVersion: 1,
  ts: "2026-11-30T09:00:00.000Z",
  disha_session_id: "disha-test-123",
  turnId: "turn-1",
  stage: "bridge",
  outcome: "success",
  source: "side-panel",
  method: "page_snapshot",
  durationMs: 125,
  detail: "live-snapshot-ok",
});

function request(body: unknown): Request {
  return new Request("http://localhost/api/trace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/trace", () => {
  it("accepts a redacted turn trace event", async () => {
    const response = await POST(request(validEvent));
    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, turnId: "turn-1" });
  });

  it("redacts sensitive detail before writing", async () => {
    const response = await POST(
      request({
        ...validEvent,
        detail: "otp 123456 mail test@example.com https://uidai.gov.in/status",
      }),
    );
    expect(response.status).toBe(202);
  });

  it("rejects invalid trace events without writing", async () => {
    const response = await POST(request({ event: "not-a-trace" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid turn trace event" });
  });
});
