import { describe, expect, it } from "vitest";
import { CAPTIONS_NOTICE } from "./captions";

describe("reduced captions disclosure", () => {
  it("states plainly that live captions are unavailable in all three languages", () => {
    expect(CAPTIONS_NOTICE.en).toContain("Live captions are unavailable");
    expect(CAPTIONS_NOTICE.hi).toContain("लाइव कैप्शन उपलब्ध नहीं हैं");
    expect(CAPTIONS_NOTICE.bn).toContain("লাইভ ক্যাপশন উপলব্ধ নেই");
  });

  it("names the substitutes that are actually implemented", () => {
    for (const notice of Object.values(CAPTIONS_NOTICE)) {
      expect(notice.length).toBeGreaterThan(40);
    }
    expect(CAPTIONS_NOTICE.en).toContain("highlights the instruction");
    expect(CAPTIONS_NOTICE.en).toContain("voice orb");
  });
});
