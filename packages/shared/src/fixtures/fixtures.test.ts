import { describe, expect, it } from "vitest";
import { SnapshotSchema } from "../schemas/snapshot";
import { TranscriptFixtureSchema } from "../schemas/transcript";
import { hinglishTranscriptFixture } from "./hinglish-transcript";
import { redactedSnapshotFixture } from "./redacted-snapshot";

describe("golden fixtures", () => {
  it("contains no raw Aadhaar or OTP values", () => {
    const serialised = JSON.stringify([
      redactedSnapshotFixture,
      hinglishTranscriptFixture,
    ]);

    expect(serialised).not.toMatch(/\b\d{12}\b/);
    expect(serialised).not.toMatch(/\b\d{6}\b/);
    expect(serialised).toContain("[REDACTED]");
  });

  it("parses both fixtures through their schemas", () => {
    expect(SnapshotSchema.safeParse(redactedSnapshotFixture).success).toBe(
      true,
    );
    expect(
      TranscriptFixtureSchema.safeParse(hinglishTranscriptFixture).success,
    ).toBe(true);
  });
});
