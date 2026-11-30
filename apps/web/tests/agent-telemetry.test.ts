import { describe, expect, it } from "vitest";
import {
  buildPagePlanRequestLog,
  buildPagePlanResponseLog,
} from "../lib/agent-telemetry";
import { makePagePlanRequest } from "./page-plan.fixtures";

const plan = {
  turnId: "turn-1",
  targetId: "el-3",
  confidence: 0.93,
  evidence: "button Check status",
  sayHi: "Check status बटन दबाएँ।",
  sayEn: "Press Check status.",
};

describe("agent telemetry", () => {
  it("records approved crawl-card metadata without raw page text", () => {
    const event = buildPagePlanRequestLog(
      makePagePlanRequest(),
      "bolna-page-plan",
    );
    const serialized = JSON.stringify(event);

    expect(event.event).toBe("page-plan.request");
    expect(event.source).toBe("bolna-page-plan");
    expect(event.flowCardDrift).toEqual([]);
    expect(event.flowCard).toMatchObject({
      id: "flow-status-check",
      portal: "example.gov.in",
      goal: "Check application status",
      stepCount: 1,
      crawledAt: "2026-11-28T00:00:00.000Z",
      approvedBy: "human-reviewer",
      sourceUrlCount: 1,
      sourceHosts: ["example.gov.in"],
    });
    expect(event.snapshot).toMatchObject({
      urlOrigin: "https://example.gov.in",
      candidateCount: 3,
      truncated: false,
    });
    expect(serialized).not.toContain("[REDACTED]");
    expect(serialized).not.toContain(
      "https://example.gov.in/application/status",
    );
  });

  it("records the exact plan text returned to Bolna", () => {
    const event = buildPagePlanResponseLog(
      makePagePlanRequest(),
      "bolna-page-plan",
      plan,
      "found",
      false,
      42,
    );

    expect(event.event).toBe("page-plan.response");
    expect(event.reason).toBe("found");
    expect(event.cacheHit).toBe(false);
    expect(event.durationMs).toBe(42);
    expect(event.plan).toMatchObject({
      targetId: "el-3",
      confidence: 0.93,
      sayHi: plan.sayHi,
      sayEn: plan.sayEn,
      sayBn: null,
    });
  });
});
