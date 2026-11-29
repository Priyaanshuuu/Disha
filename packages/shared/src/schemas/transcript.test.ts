import { describe, expect, it } from "vitest";
import { TranscriptFixtureSchema } from "./transcript";
import { hinglishTranscriptFixture } from "../fixtures/hinglish-transcript";

describe("TranscriptFixtureSchema", () => {
  it("round-trips the Hinglish golden fixture with token language IDs", () => {
    const parsed = TranscriptFixtureSchema.parse(hinglishTranscriptFixture);
    expect(parsed).toEqual(hinglishTranscriptFixture);
    expect(parsed.tokens.some((token) => token.language === "en")).toBe(true);
  });

  it("rejects a transcript that claims an unverified language", () => {
    const result = TranscriptFixtureSchema.safeParse({
      ...hinglishTranscriptFixture,
      language: "ta",
    });

    expect(result.success).toBe(false);
  });
});
