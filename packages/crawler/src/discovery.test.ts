import { describe, expect, it } from "vitest";
import { extractLinks, hostAllowed, hostnameOf, sitemapLocs } from "./discovery";

describe("sitemapLocs", () => {
  it("extracts loc values and decodes XML entities", () => {
    const xml = [
      '<?xml version="1.0"?>',
      "<urlset>",
      "<url><loc> https://example.gov.in/a?x=1&amp;y=2 </loc></url>",
      "<url><loc><![CDATA[https://example.gov.in/b]]></loc></url>",
      "</urlset>",
    ].join("");

    expect(sitemapLocs(xml)).toEqual([
      "https://example.gov.in/a?x=1&y=2",
      "https://example.gov.in/b",
    ]);
  });
});

describe("extractLinks", () => {
  it("returns absolute normalized URLs and leaves host filtering to the caller", () => {
    const html = [
      '<a href="/one?utm_source=news">One</a>',
      '<a href="two">Two</a>',
      '<a href="https://other.gov.in/x">External</a>',
      '<a href="mailto:help@example.gov.in">Mail</a>',
      '<script>var link = "/not-a-real-anchor";</script>',
    ].join("");

    const links = extractLinks(html, "https://example.gov.in/base/page");
    expect(links).toEqual([
      "https://example.gov.in/one",
      "https://example.gov.in/base/two",
      "https://other.gov.in/x",
    ]);
    expect(links.filter((link) => hostnameOf(link) === "example.gov.in")).toHaveLength(2);
  });
});

describe("hostAllowed", () => {
  it("supports exact hosts and wildcard suffixes", () => {
    expect(hostAllowed("portal.gov.in", ["portal.gov.in"])).toBe(true);
    expect(hostAllowed("sub.portal.gov.in", ["*.portal.gov.in"])).toBe(true);
    expect(hostAllowed("portal.gov.in", ["*.portal.gov.in"])).toBe(true);
    expect(hostAllowed("evil.test", ["portal.gov.in"])).toBe(false);
  });
});
