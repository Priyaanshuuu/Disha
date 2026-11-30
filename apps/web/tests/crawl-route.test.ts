import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { crawlPortalMock } = vi.hoisted(() => ({ crawlPortalMock: vi.fn() }));

vi.mock("@disha/crawler", async () => {
  const actual = await vi.importActual<typeof import("@disha/crawler")>(
    "@disha/crawler",
  );
  return {
    ...actual,
    crawlPortal: crawlPortalMock,
  };
});

import { POST } from "../app/api/crawl/route";

const CRAWL_TOKEN_ENV = "DISHA_CRAWL_TOKEN";
const originalToken = process.env[CRAWL_TOKEN_ENV];

function localRequest(body: unknown): Request {
  return new Request("http://127.0.0.1:3000/api/crawl", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-disha-crawl-token": "crawl-test-token",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/crawl", () => {
  beforeEach(() => {
    process.env[CRAWL_TOKEN_ENV] = "crawl-test-token";
    crawlPortalMock.mockReset();
  });

  afterEach(() => {
    if (originalToken === undefined) {
      delete process.env[CRAWL_TOKEN_ENV];
    } else {
      process.env[CRAWL_TOKEN_ENV] = originalToken;
    }
  });

  it("refuses a portal that is not on the allowlist", async () => {
    const response = await POST(localRequest({ portal: "Unknown Portal" }));

    expect(response.status).toBe(404);
    expect(crawlPortalMock).not.toHaveBeenCalled();
  });

  it("runs the allowlisted mock portal and returns a redacted report", async () => {
    crawlPortalMock.mockResolvedValueOnce({
      portal: "Disha Mock Portal",
      status: "ok",
      startedAt: "2026-11-30T06:00:00.000Z",
      finishedAt: "2026-11-30T06:00:06.000Z",
      robots: {
        groups: [],
        sitemaps: [],
        matchedUserAgent: "*",
      },
      robotsFetched: true,
      pages: [],
      skipped: [],
      log: [],
    });

    const response = await POST(localRequest({ portal: "Disha Mock Portal" }));
    const body = (await response.json()) as { portal: string; status: string };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toMatchObject({
      portal: "Disha Mock Portal",
      status: "ok",
    });
    expect(crawlPortalMock).toHaveBeenCalledTimes(1);
  });
});
