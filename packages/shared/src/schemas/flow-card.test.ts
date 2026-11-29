import { describe, expect, it } from "vitest";
import { FlowCardSchema } from "./flow-card";

const flowCard = {
  id: "status-check",
  portal: "example.gov.in",
  goal: "Check application status",
  languageHints: ["status", "स्थिति"],
  steps: [
    {
      intent: "open status",
      match: { nameIncludes: ["Check status"], role: "button" },
      selectorHints: ["[data-disha-id='el-3']"],
      sensitive: false,
      say: {
        "hi-IN": "स्थिति देखने के लिए 'Check status' दबाएँ।",
        "en-IN": "Press 'Check status' to see the status.",
      },
    },
  ],
  sourceUrls: ["https://example.gov.in/"],
  crawledAt: "2026-11-29T00:00:00.000Z",
  approvedBy: "fixture",
  approvedAt: "2026-11-29T00:00:00.000Z",
};

describe("FlowCardSchema", () => {
  it("accepts a human-approved fixture", () => {
    expect(FlowCardSchema.parse(flowCard)).toEqual(flowCard);
  });

  it("rejects a card without approval metadata", () => {
    const unapproved: Record<string, unknown> = { ...flowCard };
    delete unapproved.approvedBy;
    delete unapproved.approvedAt;
    expect(FlowCardSchema.safeParse(unapproved).success).toBe(false);
  });
});
