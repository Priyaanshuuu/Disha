import { describe, expect, it } from "vitest";
import { classifyInterruptionPhrase } from "./interruption-policy";

describe("classifyInterruptionPhrase", () => {
  it("treats Hindi and English backchannels as continuations", () => {
    expect(classifyInterruptionPhrase("हाँ-हाँ")).toBe("backchannel");
    expect(classifyInterruptionPhrase("हाँ जी")).toBe("backchannel");
    expect(classifyInterruptionPhrase("ok, continue")).toBe("backchannel");
  });

  it("treats Hindi and English stop phrases as immediate stops", () => {
    expect(classifyInterruptionPhrase("रुको")).toBe("stop");
    expect(classifyInterruptionPhrase("रुको, wo button nahi dikh raha")).toBe(
      "stop",
    );
    expect(classifyInterruptionPhrase("stop please")).toBe("stop");
  });

  it("does not invent a policy for unrelated speech", () => {
    expect(classifyInterruptionPhrase("PAN card kaise milega")).toBe("none");
    expect(classifyInterruptionPhrase("")).toBe("none");
  });
});
