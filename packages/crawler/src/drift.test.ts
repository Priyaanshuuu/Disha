import { describe, expect, it } from "vitest";
import { assessCardDrift } from "./drift";

describe("assessCardDrift", () => {
  it("flags both host and signature mismatches with stable codes", () => {
    const findings = assessCardDrift(
      {
        sourceUrls: ["https://example.gov.in/apply"],
        steps: [{ expectedNextSignature: "old-signature" }],
      },
      { url: "https://other.gov.in/status", signature: "new-signature" },
    );

    expect(findings.map((finding) => finding.code)).toEqual([
      "HOST_MISMATCH",
      "SIGNATURE_MISMATCH",
    ]);
    expect(findings.every((finding) => finding.message.length > 0)).toBe(true);
    expect(findings.every((finding) => finding.url === "https://other.gov.in/status")).toBe(
      true,
    );
  });

  it("does not invent drift when no expected signature is present", () => {
    expect(
      assessCardDrift(
        { sourceUrls: ["https://example.gov.in/apply"], steps: [{}] },
        { url: "https://example.gov.in/status", signature: "anything" },
      ),
    ).toEqual([]);
  });

  it("does not flag a matching expected signature", () => {
    const findings = assessCardDrift(
      {
        sourceUrls: ["https://example.gov.in/apply"],
        steps: [
          { expectedNextSignature: "first" },
          { expectedNextSignature: "live-signature" },
        ],
      },
      { url: "https://example.gov.in/status", signature: "live-signature" },
    );
    expect(findings).toEqual([]);
  });
});
