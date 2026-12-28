import { describe, expect, it } from "vitest";
import { classifyActionTag, detectFlow, matchSiteAdapter } from "./site-adapters";

describe("site adapters", () => {
  it("matches UIDAI portal", () => {
    const a = matchSiteAdapter("https://uidai.gov.in/en/my-aadhaar/download-aadhaar.html");
    expect(a?.name).toBe("UIDAI Aadhaar");
    expect(a?.knownFlows).toContain("download-eaadhaar");
  });

  it("returns null for unknown site", () => {
    expect(matchSiteAdapter("https://example.com")).toBeNull();
  });

  it("detects flow from query", () => {
    const a = matchSiteAdapter("https://uidai.gov.in/en/");
    expect(detectFlow("download e aadhaar", "https://uidai.gov.in/en/", a?.knownFlows ?? [])).toBe("download-eaadhaar");
  });

  it("classifies action tag", () => {
    expect(classifyActionTag("click on Yes", [])).toBe("click");
    expect(classifyActionTag("download aadhaar", ["download-eaadhaar"])).toBe("download-eaadhaar");
  });
});
