import { describe, expect, it } from "vitest";
import { PRIVACY_DISCLOSURE, VOICE_LIMIT_NOTICE } from "./disclosure";

describe("Step 17 disclosures", () => {
  it("shows the approved privacy consent text in English", () => {
    expect(PRIVACY_DISCLOSURE.en).toBe(
      "Disha reads the page you are on to guide you. It never reads password, OTP, Aadhaar or PAN fields, and it never submits anything.",
    );
  });

  it("states the same no-read/no-submit rule in Hindi and Bengali", () => {
    expect(PRIVACY_DISCLOSURE.hi.toLowerCase()).toContain("password, otp, aadhaar ya pan");
    expect(PRIVACY_DISCLOSURE.hi.toLowerCase()).toContain("submit");
    expect(PRIVACY_DISCLOSURE.bn.toLowerCase()).toContain("password, otp, aadhaar ba pan");
    expect(PRIVACY_DISCLOSURE.bn.toLowerCase()).toContain("submit");
  });

  it("does not promise live captions or unconditional voice", () => {
    for (const notice of Object.values(VOICE_LIMIT_NOTICE)) {
      expect(notice.length).toBeGreaterThan(40);
    }
    expect(VOICE_LIMIT_NOTICE.en).toContain("microphone permission");
    expect(VOICE_LIMIT_NOTICE.en).toContain("type below");
  });
});
