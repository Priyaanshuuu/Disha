import { describe, expect, it } from "vitest";
import { BridgeRequestSchema } from "./bridge";
import { redactedSnapshotFixture } from "../fixtures/redacted-snapshot";

const sessionId = "session-1";

describe("BridgeRequestSchema", () => {
  it("discriminates page_snapshot requests", () => {
    const request = {
      method: "page_snapshot",
      disha_session_id: sessionId,
      turnId: "turn-1",
      reason: " locating the status button ",
    };

    expect(BridgeRequestSchema.parse(request)).toEqual(request);
  });

  it("discriminates page_plan requests carrying a snapshot", () => {
    const request = {
      method: "page_plan",
      disha_session_id: sessionId,
      turnId: "turn-2",
      language: "hi",
      snapshot: redactedSnapshotFixture,
    };

    expect(BridgeRequestSchema.parse(request)).toEqual(request);
  });

  it("rejects unknown methods", () => {
    const result = BridgeRequestSchema.safeParse({
      method: "page_click",
      disha_session_id: sessionId,
      turnId: "turn-3",
    });

    expect(result.success).toBe(false);
  });

  it("rejects unknown fields on a known method", () => {
    const result = BridgeRequestSchema.safeParse({
      method: "page_describe",
      disha_session_id: sessionId,
      turnId: "turn-4",
      id: "el-3",
      value: "should-never-arrive",
    });

    expect(result.success).toBe(false);
  });
});
