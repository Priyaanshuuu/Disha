import { describe, expect, it } from "vitest";
import { GET } from "../app/api/flows/route";

describe("GET /api/flows", () => {
  it("returns approved cards, drafts and crawled pages with no-store", async () => {
    const response = await GET();
    const body = (await response.json()) as {
      approved: Array<{ id: string }>;
      drafts: unknown[];
      crawledPages: Array<{ url: string }>;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.approved.map((card) => card.id)).toContain(
      "uidai-check-update-status",
    );
    expect(body.drafts.length).toBeGreaterThan(0);
    expect(body.crawledPages.map((page) => page.url)).toContain(
      "https://uidai.gov.in/",
    );
  });
});
