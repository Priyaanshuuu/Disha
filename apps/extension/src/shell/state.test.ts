import { describe, expect, it } from "vitest";
import { panelStateCopy, panelStateReducer } from "./state";

describe("panelStateReducer", () => {
  it("moves through the voice states on explicit actions", () => {
    expect(panelStateReducer("idle", { type: "voice:start" })).toBe("listening");
    expect(panelStateReducer("listening", { type: "think" })).toBe("thinking");
    expect(panelStateReducer("thinking", { type: "speak" })).toBe("speaking");
    expect(panelStateReducer("speaking", { type: "voice:stop" })).toBe("idle");
  });

  it("supports error, text-only and reset from any state", () => {
    expect(panelStateReducer("speaking", { type: "error" })).toBe("error");
    expect(panelStateReducer("error", { type: "text" })).toBe("text-only");
    expect(panelStateReducer("text-only", { type: "reset" })).toBe("idle");
  });
});

describe("panelStateCopy", () => {
  it("provides Hindi and English copy for every state", () => {
    for (const state of [
      "idle",
      "listening",
      "thinking",
      "speaking",
      "error",
      "text-only",
    ] as const) {
      expect(panelStateCopy(state, "hi").title.length).toBeGreaterThan(0);
      expect(panelStateCopy(state, "en").title.length).toBeGreaterThan(0);
    }
  });
});
