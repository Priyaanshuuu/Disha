import { describe, expect, it } from "vitest";
import { isPathAllowed, parseRobotsTxt } from "./robots";

describe("robots parsing and path rules", () => {
  it("uses the longest matching path and lets an equal Allow win", () => {
    const policy = parseRobotsTxt(
      [
        "User-agent: *",
        "Disallow: /tmp",
        "Allow: /tmp/public",
        "Disallow: /tmp/private",
        "Disallow: /same",
        "Allow: /same",
      ].join("\n"),
    );

    expect(isPathAllowed(policy, "/tmp/public/page")).toBe(true);
    expect(isPathAllowed(policy, "/tmp/private/page")).toBe(false);
    expect(isPathAllowed(policy, "/tmp/other")).toBe(false);
    expect(isPathAllowed(policy, "/same")).toBe(true);
    expect(isPathAllowed(policy, "/unmentioned")).toBe(true);
  });

  it("blocks everything for Disallow: / and allows everything for empty Disallow", () => {
    const blocked = parseRobotsTxt("User-agent: *\nDisallow: /");
    expect(isPathAllowed(blocked, "/")).toBe(false);
    expect(isPathAllowed(blocked, "/anything?x=1")).toBe(false);

    const allowed = parseRobotsTxt("User-agent: *\nDisallow:");
    expect(isPathAllowed(allowed, "/")).toBe(true);
    expect(isPathAllowed(allowed, "/private")).toBe(true);
  });

  it("selects the specific user-agent group and records delay and sitemap", () => {
    const text = [
      "User-agent: *",
      "Disallow: /",
      "Crawl-delay: 9",
      "Sitemap: https://example.gov.in/sitemap.xml",
      "",
      "User-agent: DishaCrawler/0.1",
      "Allow: /",
      "Crawl-delay: 1",
    ].join("\n");
    const policy = parseRobotsTxt(text, "DishaCrawler/0.1 (+offline)");

    expect(policy.matchedUserAgent).toBe("DishaCrawler/0.1");
    expect(isPathAllowed(policy, "/public")).toBe(true);
    expect(policy.sitemaps).toEqual(["https://example.gov.in/sitemap.xml"]);
    expect(
      policy.groups.find((group) => group.userAgents.includes("*"))
        ?.crawlDelaySeconds,
    ).toBe(9);
  });

  it("falls back to the wildcard group for an unknown user agent", () => {
    const policy = parseRobotsTxt(
      "User-agent: OtherBot\nAllow: /\n\nUser-agent: *\nDisallow: /private",
      "DishaCrawler/0.1",
    );
    expect(policy.matchedUserAgent).toBe("*");
    expect(isPathAllowed(policy, "/private")).toBe(false);
    expect(isPathAllowed(policy, "/public")).toBe(true);
  });
});
