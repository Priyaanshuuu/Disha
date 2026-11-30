import { describe, expect, it } from "vitest";
import { panelStateCopy, panelStateReducer } from "./state";

describe("panelStateCopy", () => {
  it("has Bengali copy for the Step 14 language", () => {
    expect(panelStateCopy("idle", "bn").title).toBe("প্রস্তুত");
    expect(panelStateCopy("error", "bn").detail).toContain("টাইপ");
  });
});

describe("panelStateReducer", () => {
  it("moves through the voice states on explicit actions", () => {
    expect(panelStateReducer("idle", { type: "voice:start" })).toBe("listening");
    expect(panelStateReducer("listening", { type: "think" })).toBe("thinking");
    expect(panelStateReducer("thinking", { type: "speak" })).toBe("speaking");
    expect(panelStateReducer("speaking", { type: "voice:stop" })).toBe("idle");
  });

  it("maps SDK call states to panel states", () => {
    expect(
      panelStateReducer("idle", { type: "call-state", state: "connecting" }),
    ).toBe("connecting");
    expect(
      panelStateReducer("connecting", { type: "call-state", state: "ringing" }),
    ).toBe("ringing");
    expect(
      panelStateReducer("ringing", { type: "call-state", state: "active" }),
    ).toBe("listening");
    expect(
      panelStateReducer("listening", { type: "call-state", state: "idle" }),
    ).toBe("idle");
    expect(panelStateReducer("listening", { type: "call-end" })).toBe("ended");
    expect(panelStateReducer("speaking", { type: "interrupt" })).toBe("listening");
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
      "connecting",
      "ringing",
      "listening",
      "thinking",
      "speaking",
      "ended",
      "error",
      "text-only",
    ] as const) {
      expect(panelStateCopy(state, "hi").title.length).toBeGreaterThan(0);
      expect(panelStateCopy(state, "en").title.length).toBeGreaterThan(0);
    }
  });
});
