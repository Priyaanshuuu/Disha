import {
  redactedSnapshotFixture,
  type FlowCard,
  type Snapshot,
} from "@disha/shared";
import type { PagePlanApiRequest } from "../app/api/page-plan/contract";

export function makeSnapshot(): Snapshot {
  return structuredClone(redactedSnapshotFixture);
}

export function makeApprovedFlowCard(): FlowCard {
  return {
    id: "flow-status-check",
    portal: "example.gov.in",
    goal: "Check application status",
    languageHints: ["hi-IN", "en-IN"],
    steps: [
      {
        intent: "Find the status check button",
        match: {
          nameIncludes: ["Check status"],
          role: "button",
        },
        selectorHints: ['[data-disha-id="el-3"]'],
        expectedNextSignature: "fixture-signature-v2",
        sensitive: false,
        say: {
          "hi-IN": "चेक स्टेटस बटन दबाएँ।",
          "en-IN": "Press Check status.",
        },
      },
    ],
    sourceUrls: ["https://example.gov.in/application/status"],
    crawledAt: "2026-11-28T00:00:00.000Z",
    approvedBy: "human-reviewer",
    approvedAt: "2026-11-29T00:00:00.000Z",
  };
}

export function makePagePlanRequest(
  overrides: Partial<PagePlanApiRequest> = {},
): PagePlanApiRequest {
  return {
    method: "page_plan",
    disha_session_id: "disha-page-plan-test",
    turnId: "turn-1",
    language: "hi",
    hint: "Check application status",
    snapshot: overrides.snapshot ?? makeSnapshot(),
    flowCard: overrides.flowCard ?? makeApprovedFlowCard(),
    ...overrides,
  };
}
