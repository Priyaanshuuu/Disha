import { describe, expect, it } from "vitest";
import {
  CrawledPageSchema,
  CrawlReportSchema,
  FlowDraftSchema,
  PortalConfigSchema,
  RobotsPolicySchema,
} from "./schemas";

describe("crawler schemas", () => {
  it("requires a start URL in a portal config", () => {
    expect(PortalConfigSchema.safeParse({ allowedHosts: ["example.gov.in"] }).success).toBe(
      false,
    );
    expect(
      PortalConfigSchema.safeParse({ startUrl: "https://example.gov.in/" }).success,
    ).toBe(true);
  });

  it("keeps flow drafts unapproved and strict", () => {
    const draft = {
      id: "status-check",
      portal: "example.gov.in",
      goal: "Check application status",
      languageHints: ["status"],
      steps: [
        {
          intent: "open status",
          match: { nameIncludes: ["Check status"] },
          selectorHints: [],
          expectedNextSignature: "abc",
          sensitive: false,
          say: { "hi-IN": "स्थिति देखें", "en-IN": "See status" },
        },
      ],
      sourceUrls: ["https://example.gov.in/"],
      crawledAt: "2026-11-30T00:00:00.000Z",
    };

    expect(FlowDraftSchema.parse(draft)).toEqual(draft);
    expect(
      FlowDraftSchema.safeParse({ ...draft, approvedBy: "human", approvedAt: "now" })
        .success,
    ).toBe(false);
  });

  it("rejects leaked field values on crawled pages", () => {
    const page = {
      url: "https://example.gov.in/",
      crawledAt: "2026-11-30T00:00:00.000Z",
      httpStatus: 200,
      robotsRule: "*",
      signature: "abc",
      candidates: [],
      headings: [],
      forms: [],
      links: [],
      diff: "new",
    };
    expect(CrawledPageSchema.safeParse({ ...page, value: "123456789012" }).success).toBe(
      false,
    );
    expect(RobotsPolicySchema.safeParse({ groups: [], sitemaps: [], matchedUserAgent: "*" }).success).toBe(
      true,
    );
    expect(
      CrawlReportSchema.safeParse({ status: "ok", pages: [], log: [] }).success,
    ).toBe(false);
  });
});
