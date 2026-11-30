import { describe, expect, it, vi } from "vitest";
import { crawlPortal } from "./crawl";

const fixedNow = (): Date => new Date("2026-11-30T00:00:00.000Z");

function urlOf(input: RequestInfo | URL): string {
  return typeof input === "string"
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url;
}

describe("crawlPortal", () => {
  it("paces requests, uses the sitemap first, and skips disallowed or external links", async () => {
    const robots = [
      "User-agent: *",
      "Allow: /",
      "Sitemap: https://example.gov.in/sitemap.xml",
    ].join("\n");
    const sitemap = [
      '<?xml version="1.0"?>',
      "<urlset><url><loc>https://example.gov.in/sitemap-page</loc></url></urlset>",
    ].join("");
    const pages: Record<string, string> = {
      "https://example.gov.in/home":
        '<html><body><a href="/child">Child</a><a href="/login">Login</a><a href="https://evil.test/x">External</a></body></html>',
      "https://example.gov.in/sitemap-page":
        "<html><body><button>From sitemap</button></body></html>",
      "https://example.gov.in/child":
        "<html><body><button>Apply</button></body></html>",
    };

    const seenInits: Array<RequestInit | undefined> = [];
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        seenInits.push(init);
        const url = urlOf(input);
        if (url.endsWith("/robots.txt")) {
          return new Response(robots, {
            status: 200,
            headers: { "content-type": "text/plain" },
          });
        }
        if (url.endsWith("/sitemap.xml")) {
          return new Response(sitemap, {
            status: 200,
            headers: { "content-type": "application/xml" },
          });
        }
        if (pages[url]) {
          return new Response(pages[url], {
            status: 200,
            headers: { "content-type": "text/html" },
          });
        }
        return new Response("not found", { status: 404 });
      },
    );
    const sleeps: number[] = [];

    const report = await crawlPortal(
      {
        startUrls: ["https://example.gov.in/home"],
        allowedHosts: ["example.gov.in"],
        minDelayMs: 2000,
        maxDepth: 2,
        maxPages: 10,
      },
      {
        fetchImpl,
        now: fixedNow,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    expect(report.status).toBe("ok");
    expect(report.robotsFetched).toBe(true);
    expect(report.robots.matchedUserAgent).toBe("*");
    expect(report.pages.map((page) => new URL(page.url).pathname)).toEqual([
      "/sitemap-page",
      "/home",
      "/child",
    ]);
    expect(sleeps.length).toBeGreaterThanOrEqual(4);
    expect(sleeps.every((ms) => ms >= 2000)).toBe(true);
    expect(report.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: "login-or-personal-path" }),
        expect.objectContaining({ reason: "external-host-not-followed" }),
      ]),
    );
    expect(report.log.every((entry) => Boolean(entry.at))).toBe(true);

    const firstInit = seenInits[0];
    expect(firstInit?.cache).toBe("no-store");
    const headers = firstInit?.headers as Record<string, string>;
    expect(headers["user-agent"]).toContain("DishaCrawler");
  });

  it("refuses on a robots.txt 5xx without fetching any page", async () => {
    const pageFetch = vi.fn(async (): Promise<Response> => new Response("page"));
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL): Promise<Response> => {
        if (urlOf(input).endsWith("/robots.txt")) {
          return new Response("temporarily unavailable", { status: 503 });
        }
        return pageFetch();
      },
    );

    const report = await crawlPortal(
      { startUrl: "https://example.gov.in/", allowedHosts: ["example.gov.in"] },
      { fetchImpl, now: fixedNow, sleep: async () => undefined },
    );

    expect(report.status).toBe("refused");
    expect(report.refusalReason).toBe("robots-5xx");
    expect(report.pages).toHaveLength(0);
    expect(pageFetch).not.toHaveBeenCalled();
    expect(
      report.log.some(
        (entry) => entry.level === "error" && /robots/i.test(entry.message),
      ),
    ).toBe(true);
  });

  it("enforces the allowlist before fetching robots.txt", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<Response> => new Response("unexpected request", { status: 200 }),
    );

    const report = await crawlPortal(
      { startUrl: "https://evil.test/", allowedHosts: ["example.gov.in"] },
      { fetchImpl, now: fixedNow, sleep: async () => undefined },
    );

    expect(report.status).toBe("refused");
    expect(report.robotsFetched).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(report.skipped).toEqual([
      { url: "https://evil.test/", reason: "host-not-allowlisted" },
    ]);
  });

  it("propagates a previous signature into the page diff", async () => {
    const previousPage = {
      url: "https://example.gov.in/home",
      crawledAt: "2026-11-29T00:00:00.000Z",
      httpStatus: 200,
      robotsRule: "*",
      signature: "will-not-match",
      candidates: [],
      headings: [],
      forms: [],
      links: [],
      diff: "new" as const,
    };
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL): Promise<Response> => {
        if (urlOf(input).endsWith("/robots.txt")) {
          return new Response("User-agent: *\nAllow: /", { status: 200 });
        }
        return new Response("<html><body><button>Go</button></body></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      },
    );

    const report = await crawlPortal(
      { startUrl: "https://example.gov.in/home", minDelayMs: 0 },
      { fetchImpl, now: fixedNow, sleep: async () => undefined, previousPages: [previousPage] },
    );

    expect(report.status).toBe("ok");
    expect(report.pages[0]?.diff).toBe("changed");
  });
});
