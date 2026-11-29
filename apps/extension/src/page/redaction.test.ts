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
      }),
    ).toBe(false);
    expect(
      isSensitiveField({ type: "search", placeholder: "Search schemes" }),
    ).toBe(false);
    expect(isSensitiveField({ id: "submitApplication" })).toBe(false);
  });
});

describe("redactText", () => {
  it("removes Aadhaar, PAN and card values", () => {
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
  });

  it("removes whole lines that could contain typed secrets", () => {
    const redacted = redactText(
      "OTP 826431\nService available in Hindi\nPassword hunter2!",
    );

    expect(redacted).not.toContain("826431");
    expect(redacted).not.toContain("hunter2");
    expect(redacted).toContain("Service available in Hindi");
  });
});

describe("redactCandidateName", () => {
  it("redacts sensitive-looking labels even when called directly", () => {
    expect(redactCandidateName("Aadhaar number", "textbox")).toBe(
      "Aadhaar [redacted]",
    );
    expect(SENSITIVE_FIELD_NAME).toBe("sensitive input");
  });

  it("redacts secrets from ordinary labels but keeps the label", () => {
    const name = redactCandidateName("Track application 123456789012", "link");
    expect(name).toBe("Track application [redacted]");
  });
});
