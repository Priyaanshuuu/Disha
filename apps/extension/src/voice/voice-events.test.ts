import { describe, expect, it } from "vitest";
import {
  callEndNotice,
  panelActionForCallEnd,
  panelActionForCallState,
  panelActionForVoiceError,
  voiceNoticeForError,
  voiceOrbScale,
} from "./voice-events";

describe("voice event mapping", () => {
  it("maps every SDK call state to a panel action", () => {
    expect(panelActionForCallState("idle")).toEqual({
      type: "call-state",
      state: "idle",
    });
    expect(panelActionForCallState("connecting")).toEqual({
      type: "call-state",
      state: "connecting",
    });
    expect(panelActionForCallState("ringing")).toEqual({
      type: "call-state",
      state: "ringing",
    });
    expect(panelActionForCallState("active")).toEqual({
      type: "call-state",
      state: "active",
    });
    expect(panelActionForCallState("ended")).toEqual({ type: "call-end" });
  });

  it("maps error and call-end events to panel actions", () => {
    expect(panelActionForVoiceError()).toEqual({ type: "error" });
    expect(panelActionForCallEnd()).toEqual({ type: "call-end" });
  });

  it("gives honest, distinct copy for the required failure modes", () => {
    const mint = voiceNoticeForError({
      code: "mint_failed",
      message: "HTTP 500",
    });
    const capacity = voiceNoticeForError({
      code: "at_capacity",
      message: "busy",
      scope: "customer",
    });
    const generic = voiceNoticeForError({
      code: "connect_failed",
      message: "offline",
    });

    expect(mint).toContain("unavailable");
    expect(capacity).toContain("busy");
    expect(generic).toContain("connect");
    expect(new Set([mint, capacity, generic]).size).toBe(3);
  });

  it("does not claim success for a failed or remote call end", () => {
    expect(callEndNotice("local-hangup")).toContain("You ended");
    expect(callEndNotice("remote-hangup")).toContain("Disha ended");
    expect(callEndNotice("failed")).toContain("connection failed");
  });

  it("drives the orb scale from a clamped volume level", () => {
    expect(voiceOrbScale(0)).toBe(1);
    expect(voiceOrbScale(-1)).toBe(1);
    expect(voiceOrbScale(0.5)).toBeCloseTo(1.275);
    expect(voiceOrbScale(1)).toBeCloseTo(1.55);
    expect(voiceOrbScale(2)).toBeCloseTo(1.55);
    expect(voiceOrbScale(Number.NaN)).toBe(1);
  });
});
