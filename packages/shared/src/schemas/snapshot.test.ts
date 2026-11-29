import { describe, expect, it } from "vitest";
import { ElementCandidateSchema, SnapshotSchema } from "./snapshot";
import { redactedSnapshotFixture } from "../fixtures/redacted-snapshot";

describe("SnapshotSchema", () => {
  it("round-trips the redacted golden fixture", () => {
    const parsed = SnapshotSchema.parse(redactedSnapshotFixture);
    expect(parsed).toEqual(redactedSnapshotFixture);
  });

  it("rejects extra fields that could leak DOM data", () => {
    const result = SnapshotSchema.safeParse({
      ...redactedSnapshotFixture,
      html: "<input value='secret'>",
    });

    expect(result.success).toBe(false);
  });

  it("rejects field values on candidates", () => {
    const textbox = redactedSnapshotFixture.candidates.find(
      (candidate) => candidate.role === "textbox",
    );

    if (!textbox) {
      throw new Error("fixture must contain a textbox");
    }

    expect(
      ElementCandidateSchema.safeParse({
        ...textbox,
        value: "123456789012",
      }).success,
    ).toBe(false);
  });
});
