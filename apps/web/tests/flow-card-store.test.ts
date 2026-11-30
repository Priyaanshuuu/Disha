import { describe, expect, it } from "vitest";
import { redactedSnapshotFixture, type Snapshot } from "@disha/shared";
import {
  assessFlowCardDrift,
  loadApprovedFlowCards,
  loadCrawlManifest,
  loadFlowDrafts,
  selectApprovedFlowCard,
} from "../lib/flow-card-store";

function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    ...structuredClone(redactedSnapshotFixture),
    ...overrides,
  };
}

describe("flow-card store", () => {
  it("loads zod-valid approved cards, drafts and crawl provenance", async () => {
    const [cards, drafts, manifest] = await Promise.all([
      loadApprovedFlowCards(),
      loadFlowDrafts(),
      loadCrawlManifest(),
    ]);

    expect(cards.map((card) => card.id)).toEqual([
      "uidai-check-update-status",
      "mock-check-status",
    ]);
    expect(drafts.length).toBeGreaterThan(0);
    expect(manifest.pages.some((page) => page.url === "https://uidai.gov.in/")).toBe(
      true,
    );
    expect(
      manifest.pages.some(
        (page) => page.url === "http://127.0.0.1:3000/mock-portal",
      ),
    ).toBe(true);
  });

  it("selects the approved UIDAI card for a UIDAI live snapshot", async () => {
    const cards = await loadApprovedFlowCards();
    const selection = selectApprovedFlowCard(cards, {
      snapshot: snapshot({
        url: "https://uidai.gov.in/",
        title: "UIDAI — Unique Identification Authority of India",
      }),
      hint: "check update status",
      language: "hi",
    });

    expect(selection.card?.id).toBe("uidai-check-update-status");
    expect(selection.score).toBeGreaterThanOrEqual(6);
    expect(selection.drift).toEqual([]);
  });

  it("drops selector hints from a stale card and flags drift", async () => {
    const cards = await loadApprovedFlowCards();
    const mockCard = cards.find((card) => card.id === "mock-check-status");
    expect(mockCard).toBeDefined();

    const live = snapshot({
      url: "http://127.0.0.1:3000/mock-portal",
      title: "Application status",
      signature: "button-label-changed",
    });
    const drift = assessFlowCardDrift(mockCard!, live);
    expect(drift).toContain("signature-drift");

    const selection = selectApprovedFlowCard(cards, {
      snapshot: live,
      hint: "check status",
      language: "en",
    });
    expect(selection.card?.id).toBe("mock-check-status");
    expect(selection.drift).toContain("signature-drift");
    expect(
      selection.card?.steps.every((step) => step.selectorHints.length === 0),
    ).toBe(true);
  });

  it("does not attach a card for an unrelated portal", async () => {
    const cards = await loadApprovedFlowCards();
    const selection = selectApprovedFlowCard(cards, {
      snapshot: snapshot(),
      hint: "check application status",
      language: "hi",
    });

    expect(selection.card).toBeNull();
    expect(selection.score).toBe(-1);
  });
});
