import { ElementCandidateSchema } from "@disha/shared";
import { describe, expect, it } from "vitest";
import { extractCrawledPage } from "./extract";

const html = `
<html><head><script>var doNotEmit = "do-not-emit";</script></head>
<body>
<h1> Check Status </h1>
<form name="application">
  <label>Aadhaar</label>
  <input name="aadhaar" placeholder="Aadhaar number" value="123456789012">
  <input name="fullName" value="Secret Name">
  <select name="district"><option>District</option></select>
  <button type="submit">Submit request</button>
</form>
<a href="/status">Check status</a>
</body></html>`;

const baseInput = {
  html,
  url: "https://example.gov.in/apply",
  crawledAt: "2026-11-30T00:00:00.000Z",
  robotsRule: "*",
};

describe("extractCrawledPage", () => {
  it("redacts sensitive values and keeps only schema-safe structure", () => {
    const page = extractCrawledPage(baseInput);
    const serialized = JSON.stringify(page);

    expect(serialized).not.toContain("123456789012");
    expect(serialized).not.toContain("Secret Name");
    expect(serialized).not.toContain("do-not-emit");

    const aadhaar = page.candidates.find(
      (candidate) => candidate.selector === 'input[name="aadhaar"]',
    );
    expect(aadhaar?.sensitive).toBe(true);
    expect(aadhaar?.name).toBe("[redacted]");
    expect(page.candidates.every((candidate) => ElementCandidateSchema.safeParse(candidate).success)).toBe(true);
    expect(page.headings).toEqual(["Check Status"]);
    expect(page.forms).toEqual([
      {
        name: "application",
        fieldCount: 3,
        sensitiveFieldCount: 1,
        submitLabel: "Submit request",
      },
    ]);
    expect(page.links).toEqual(["https://example.gov.in/status"]);
  });

  it("computes stable signatures and diffs only against a previous signature", () => {
    const first = extractCrawledPage(baseInput);
    const repeated = extractCrawledPage({ ...baseInput, previousSignature: first.signature });
    const changed = extractCrawledPage({
      ...baseInput,
      html: html.replace("Submit request", "Submit now"),
      previousSignature: first.signature,
    });
    const drifted = extractCrawledPage({
      ...baseInput,
      previousSignature: "0000000000000000",
    });

    expect(first.diff).toBe("new");
    expect(repeated.diff).toBe("unchanged");
    expect(repeated.signature).toBe(first.signature);
    expect(changed.diff).toBe("changed");
    expect(changed.signature).not.toBe(first.signature);
    expect(drifted.diff).toBe("changed");
  });
});
