import { describe, expect, it } from "vitest";
import { loadApprovedFlowCards } from "../lib/flow-card-store";
import {
  DEMO_BEATS,
  DEMO_FLOWS,
  DEMO_PENDING_EVIDENCE,
  JUDGE_QA,
  statusLabel,
} from "../lib/demo-content";

describe("Step 18 demo content", () => {
  it("matches exactly the two approved flow cards", async () => {
    const cards = await loadApprovedFlowCards();

    expect(cards.map((card) => card.id)).toEqual([
      "uidai-check-update-status",
      "mock-check-status",
    ]);
    expect(DEMO_FLOWS.map((flow) => flow.cardId)).toEqual(
      cards.map((card) => card.id),
    );
    expect(DEMO_FLOWS.filter((flow) => flow.mode === "local-offline-backup")).toHaveLength(1);
  });

  it("keeps the demo talk track local and evidence-labelled", () => {
    expect(DEMO_BEATS).toHaveLength(6);
    for (const beat of DEMO_BEATS) {
      expect(beat.time).toMatch(/^\d:\d\d/);
      expect(beat.beat.length).toBeGreaterThan(3);
      expect(beat.show.length).toBeGreaterThan(10);
      expect(beat.evidence.length).toBeGreaterThan(3);
      expect(statusLabel(beat.status).length).toBeGreaterThan(2);
    }
    expect(
      DEMO_BEATS.some((beat) => beat.status === "pending-live-evidence"),
    ).toBe(true);
    expect(
      DEMO_BEATS.some((beat) => beat.status === "fixture-evidenced"),
    ).toBe(true);
  });

  it("maps every README judge question to an evidence status", () => {
    expect(JUDGE_QA.length).toBeGreaterThanOrEqual(11);
    for (const entry of JUDGE_QA) {
      expect(entry.question.length).toBeGreaterThan(5);
      expect(entry.answer.length).toBeGreaterThan(20);
      expect(entry.evidence.length).toBeGreaterThan(0);
      expect(statusLabel(entry.status).length).toBeGreaterThan(2);
    }
    const labels = new Set(JUDGE_QA.map((entry) => entry.status));
    expect(labels.has("judgement")).toBe(true);
    expect(labels.has("pending-live-evidence")).toBe(true);
    expect(labels.has("code-evidenced")).toBe(true);
  });

  it("never hides the missing live evidence", () => {
    const serialized = JSON.stringify({
      DEMO_FLOWS,
      DEMO_BEATS,
      JUDGE_QA,
      DEMO_PENDING_EVIDENCE,
    });

    expect(serialized).not.toMatch(/https?:\/\//);
    expect(DEMO_PENDING_EVIDENCE.join("\n")).toContain("Recorded two-minute video");
    expect(DEMO_PENDING_EVIDENCE.join("\n")).toContain("Two full cold-start runs");
    expect(DEMO_PENDING_EVIDENCE.join("\n")).toContain("Judge Q&A checked aloud");
  });
});
