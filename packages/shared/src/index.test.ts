import { describe, expect, it } from "vitest";
import { SHARED_PACKAGE_NAME } from "./index";

describe("workspace skeleton", () => {
  it("loads the shared package", () => {
    expect(SHARED_PACKAGE_NAME).toBe("@disha/shared");
  });
});
