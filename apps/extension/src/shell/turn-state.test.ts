import { describe, expect, it } from "vitest";
import {
  createTurnStateMachine,
  reduceTurnState,
  transitionTurnState,
} from "./turn-state";

describe("turn state machine", () => {
  it("walks one verified step and waits for the citizen", () => {
    const machine = createTurnStateMachine();
    expect(machine.dispatch({ type: "start" })).toBe("listening");
    expect(machine.dispatch({ type: "turn-committed" })).toBe("thinking");
    expect(machine.dispatch({ type: "acknowledged" })).toBe("speaking");
    expect(machine.dispatch({ type: "target-shown" })).toBe("waitingForUser");
    expect(machine.dispatch({ type: "next-step" })).toBe("thinking");
  });

  it("cancels stale work on barge-in", () => {
    expect(reduceTurnState("speaking", { type: "barge-in" })).toBe("listening");
    expect(reduceTurnState("thinking", { type: "barge-in" })).toBe("listening");
  });

  it("reports disallowed transitions instead of silently advancing", () => {
    expect(transitionTurnState("idle", { type: "target-shown" })).toEqual({
      state: "idle",
      allowed: false,
    });
    expect(transitionTurnState("idle", { type: "start" })).toEqual({
      state: "listening",
      allowed: true,
    });
  });

  it("routes errors to problem and recovers explicitly", () => {
    const machine = createTurnStateMachine();
    machine.dispatch({ type: "start" });
    expect(machine.dispatch({ type: "problem" })).toBe("problem");
    expect(machine.dispatch({ type: "recover" })).toBe("idle");
    expect(machine.reset()).toBe("idle");
  });
});
