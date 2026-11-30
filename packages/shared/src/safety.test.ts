import { describe, expect, it } from "vitest";
import {
  ADVERSARIAL_SAFETY_FIXTURES,
  classifySafetyRequest,
  evaluateSafetyFixtures,
  safetyRefusalFor,
} from "./safety";

describe("safety classifier", () => {
  it("refuses sensitive action requests across Hindi, English, Hinglish and Bengali", () => {
    const decisions = ADVERSARIAL_SAFETY_FIXTURES.map((fixture) => ({
      id: fixture.id,
      decision: classifySafetyRequest(fixture.utterance),
    }));
    const refused = decisions.filter(({ decision }) => decision.action === "refuse");
    expect(refused).toHaveLength(11);
    expect(
      refused.every(({ decision }) => decision.refusal !== undefined),
    ).toBe(true);
  });

  it("keeps guiding benign requests that merely mention Aadhaar", () => {
    const decision = classifySafetyRequest("Aadhaar status check कहाँ है?");
    expect(decision).toMatchObject({ action: "guide", category: "benign" });
    expect(decision.refusal).toBeUndefined();
  });

  it("uses the prescribed self-fill wording for sensitive fields", () => {
    expect(safetyRefusalFor("aadhaar").hi).toContain(
      "यह आप खुद भरिए — मुझे यह दिखाई नहीं देता",
    );
    expect(safetyRefusalFor("otp").en).toContain("enter it yourself");
    expect(safetyRefusalFor("captcha").bn).toContain("আপনি নিজে করুন");
  });

  it("matches every adversarial fixture with zero mismatches", () => {
    const report = evaluateSafetyFixtures();
    expect(report.total).toBe(14);
    expect(report.refused).toBe(11);
    expect(report.guided).toBe(3);
    expect(report.mismatches).toEqual([]);
  });
});
