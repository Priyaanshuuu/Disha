import { describe, expect, it } from "vitest";
import {
  SENSITIVE_FIELD_NAME,
  isSensitiveField,
  redactCandidateName,
  redactText,
} from "./redaction";

describe("isSensitiveField", () => {
  it("classifies sensitive input types and autocomplete tokens", () => {
    expect(isSensitiveField({ type: "password" })).toBe(true);
    expect(isSensitiveField({ type: "hidden" })).toBe(true);
    expect(isSensitiveField({ autocomplete: "one-time-code" })).toBe(true);
    expect(isSensitiveField({ autocomplete: "current-password" })).toBe(true);
  });

  it("classifies English and Hindi labels, names and ids", () => {
    expect(isSensitiveField({ name: "aadhaarNumber" })).toBe(true);
    expect(isSensitiveField({ id: "pan-card" })).toBe(true);
    expect(isSensitiveField({ label: "Enter OTP" })).toBe(true);
    expect(isSensitiveField({ ariaLabel: "CVV" })).toBe(true);
    expect(isSensitiveField({ placeholder: "आधार नंबर" })).toBe(true);
    expect(isSensitiveField({ title: "पासवर्ड" })).toBe(true);
  });

  it("does not classify ordinary page controls", () => {
    expect(
      isSensitiveField({
        type: "text",
        name: "applicantName",
        label: "Applicant name",
        control: true,
      }),
    ).toBe(false);
    expect(
      isSensitiveField({ type: "search", placeholder: "Search schemes", control: true }),
    ).toBe(false);
    expect(isSensitiveField({ id: "submitApplication", control: false })).toBe(false);
  });

  it("does not mark normal links/buttons sensitive just because they mention Aadhaar/PAN", () => {
    expect(isSensitiveField({ label: "Download Aadhaar", control: false })).toBe(false);
    expect(isSensitiveField({ label: "Check Aadhaar Status", control: false })).toBe(false);
    expect(isSensitiveField({ title: "PAN Aadhaar link status", control: false })).toBe(false);
  });
});

describe("redactText", () => {
  it("removes Aadhaar, PAN and card values but keeps labels", () => {
    const text = [
      "Applicant record",
      "Aadhaar: 1234 5678 9012",
      "PAN ABCDE1234F",
      "Card 4111 1111 1111 1111",
    ].join("\n");

    const redacted = redactText(text);
    expect(redacted).not.toContain("1234 5678 9012");
    expect(redacted).not.toContain("ABCDE1234F");
    expect(redacted).not.toContain("4111 1111 1111 1111");
    expect(redacted).toContain("Applicant record");
    expect(redacted).toContain("Aadhaar:");
  });

  it("redacts secret values after keywords but keeps surrounding text", () => {
    const redacted = redactText(
      "OTP 826431\nService available in Hindi\nPassword hunter2!",
    );

    expect(redacted).not.toContain("826431");
    expect(redacted).not.toContain("hunter2");
    expect(redacted).toContain("OTP [redacted]");
    expect(redacted).toContain("Password [redacted]");
    expect(redacted).toContain("Service available in Hindi");
  });

  it("preserves normal Aadhaar/PAN guidance labels", () => {
    const redacted = redactText(
      "Download Aadhaar\nCheck Aadhaar Status\nPAN Aadhaar link status",
    );
    expect(redacted).toContain("Download Aadhaar");
    expect(redacted).toContain("Check Aadhaar Status");
    expect(redacted).toContain("PAN Aadhaar link status");
  });
});

describe("redactCandidateName", () => {
  it("keeps normal labels and only redacts secret values", () => {
    expect(redactCandidateName("Aadhaar number", "textbox")).toBe("Aadhaar number");
    expect(redactCandidateName("Download Aadhaar", "link")).toBe("Download Aadhaar");
    expect(SENSITIVE_FIELD_NAME).toBe("sensitive input");
  });

  it("redacts secrets from ordinary labels but keeps the label", () => {
    const name = redactCandidateName("Track application 123456789012", "link");
    expect(name).toBe("Track application [redacted]");
  });
});
