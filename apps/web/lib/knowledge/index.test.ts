import { describe, expect, it } from "vitest";
import { findFlowCard } from "./index";

describe("findFlowCard", () => {
  it("matches localhost mock portal status flow", () => {
    const match = findFlowCard({
      url: "http://localhost:3000/mock-portal",
      hint: "check application status",
    });
    expect(match?.flowCard.id).toBe("mock-portal-status");
    expect(match?.score ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("matches UIDAI flow on uidai domain", () => {
    const match = findFlowCard({
      url: "https://uidai.gov.in/en/my-aadhaar/check-aadhaar-status.html",
      hint: "check aadhaar status",
    });
    expect(match?.flowCard.id).toBe("uidai-home");
    expect(match?.score ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("matches Sarvam Indus API key flow", () => {
    const match = findFlowCard({
      url: "https://indus.sarvam.ai/key-management",
      hint: "create api key",
    });
    expect(match?.flowCard.id).toBe("sarvam-indus-api-key");
    expect(match?.flowCard.portal.toLowerCase()).toContain("sarvam");
  });

  it("returns null when no flow card applies", () => {
    const match = findFlowCard({
      url: "https://github.com/Priyanshu-Singh97",
      hint: "open repositories",
    });
    expect(match).toBeNull();
  });
});
