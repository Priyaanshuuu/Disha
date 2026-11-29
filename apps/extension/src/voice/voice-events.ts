import type { CallError, CallState } from "@bolna/web-call";
import type { PanelAction } from "../shell/state";

export function panelActionForCallState(state: CallState): PanelAction {
  switch (state) {
    case "connecting":
    case "ringing":
    case "active":
    case "idle":
      return { type: "call-state", state };
    case "ended":
      return { type: "call-end" };
  }
}

export function panelActionForCallEnd(): PanelAction {
  return { type: "call-end" };
}

export function panelActionForVoiceError(): PanelAction {
  return { type: "error" };
}

const ERROR_COPY: Record<CallError["code"], string> = {
  mint_failed:
    "The call is unavailable right now. Please try again in a moment or type instead.",
  at_capacity: "All lines are busy. Please try again shortly.",
  microphone_denied:
    "Microphone access is blocked. Allow it in Chrome site settings, then try again.",
  connect_failed:
    "The call could not connect. Check your connection and try again.",
  call_rejected: "The call was not accepted. Please try again shortly.",
  autoplay_blocked:
    "Audio was blocked by the browser. Click Start voice again to allow playback.",
  already_active: "A call is already in progress.",
};

export function voiceNoticeForError(error: CallError): string {
  return ERROR_COPY[error.code] ?? ERROR_COPY.connect_failed;
}

export function callEndNotice(reason: string): string {
  switch (reason) {
    case "local-hangup":
      return "You ended the call.";
    case "remote-hangup":
      return "Disha ended the call.";
    case "failed":
      return "The call ended because the connection failed. Please try again.";
    default:
      return `The call ended (${reason}).`;
  }
}

export function voiceOrbScale(level: number): number {
  if (!Number.isFinite(level)) {
    return 1;
  }
  return 1 + Math.min(1, Math.max(0, level)) * 0.55;
}
