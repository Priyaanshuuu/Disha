import { describe, expect, it } from "vitest";
import {
  BridgeRequestSchema,
  SHARED_PACKAGE_NAME,
  SnapshotSchema,
  getLanguageCapability,
  hinglishTranscriptFixture,
  redactedSnapshotFixture,
} from "./index";

describe("shared public API", () => {
  it("exports the workspace smoke constant", () => {
    expect(SHARED_PACKAGE_NAME).toBe("@disha/shared");
  });

  it("exports schemas, fixtures and the language matrix together", () => {
    expect(SnapshotSchema.parse(redactedSnapshotFixture)).toEqual(
      redactedSnapshotFixture,
    );
    expect(hinglishTranscriptFixture.expectedLabel).toBe("Check Status");
    expect(getLanguageCapability("hi").sttProvider).toBe("soniox");
    expect(BridgeRequestSchema.safeParse({ method: "unknown" }).success).toBe(
      false,
    );
  });
});
