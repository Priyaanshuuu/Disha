import { describe, expect, it } from "vitest";
import {
  ContentToWorkerSchema,
  PanelToWorkerSchema,
  WorkerToContentSchema,
  WorkerToPanelSchema,
  bridgeError,
  createPrefixedId,
} from "./protocol";

describe("shell protocol", () => {
  it("accepts a valid panel bridge request", () => {
    const parsed = PanelToWorkerSchema.safeParse({
      type: "panel:bridge",
      sessionId: "disha-1",
      requestId: "req-1",
      request: {
        method: "page_snapshot",
        disha_session_id: "disha-1",
        turnId: "turn-1",
        reason: "Preview the page",
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts an interruption cancel message", () => {
    const parsed = PanelToWorkerSchema.safeParse({
      type: "panel:cancel",
      sessionId: "disha-1",
      turnId: "turn-1",
      reason: "Caller interrupted",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an unknown panel message", () => {
    expect(
      PanelToWorkerSchema.safeParse({ type: "panel:unknown" }).success,
    ).toBe(false);
  });

  it("validates worker-to-panel and content-to-worker messages", () => {
    expect(
      WorkerToPanelSchema.safeParse({
        type: "panel:page-state",
        signature: "abc123",
        url: "https://example.gov.in/status",
      }).success,
    ).toBe(true);
    expect(
      ContentToWorkerSchema.safeParse({
        type: "content:state",
        signature: "abc123",
        url: "https://example.gov.in/status",
      }).success,
    ).toBe(true);
    expect(
      WorkerToContentSchema.safeParse({
        type: "content:cancel",
        sessionId: "disha-1",
        reason: "Caller interrupted",
      }).success,
    ).toBe(true);
  });

  it("creates an error response that preserves session and turn ids", () => {
    expect(
      bridgeError(
        {
          method: "page_scroll",
          disha_session_id: "disha-1",
          turnId: "turn-1",
          id: "el-2",
          block: "center",
        },
        "NOT_FOUND",
        "No such candidate",
      ),
    ).toMatchObject({
      ok: false,
      method: "page_scroll",
      disha_session_id: "disha-1",
      turnId: "turn-1",
      error: { code: "NOT_FOUND" },
    });
  });

  it("generates prefixed ids", () => {
    expect(createPrefixedId("turn")).toMatch(/^turn-/);
  });
});
