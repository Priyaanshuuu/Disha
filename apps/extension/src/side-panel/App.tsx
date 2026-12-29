import {
  PageSnapshotRequestSchema,
  PageSnapshotResponseSchema,
  type TraceOutcome,
  type TraceStage,
  type TurnTraceEvent,
} from "@disha/shared";
import { classifyActionTag, detectFlow, matchSiteAdapter } from "../page/site-adapters";
import { classifyIntent, looksLikeHowTo } from "../shell/intent-router";
import { buildInstruction, computePageSignature, createGuidanceState, groundSubGoal, type GuidanceState } from "../shell/guidance-loop";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { RealtimeSttClient } from "../voice/stt-realtime";
import { RealtimeTtsClient } from "../voice/tts-realtime";
import { CAPTIONS_NOTICE } from "../shell/captions";
import { getChrome, type ChromePort } from "../shell/chrome-api";
import {
  PRIVACY_DISCLOSURE,
  VOICE_LIMIT_NOTICE,
} from "../shell/disclosure";
import {
  PANEL_PORT_NAME,
  PanelToWorkerSchema,
  WorkerToPanelSchema,
  createPrefixedId,
  type PanelState,
  type PanelToWorker,
} from "../shell/protocol";
import {
  panelStateCopy,
  panelStateReducer,
  type PanelAction,
  type PanelLanguage,
} from "../shell/state";
import {
  createTraceSink,
  nextClientTurnId,
  type CreateTraceEventInput,
  type TraceSink,
} from "../shell/trace";
import { formatTraceSummary } from "../shell/trace-overlay";
import {
  createTurnStateMachine,
  type TurnAction,
  type TurnState,
} from "../shell/turn-state";
// Bolna runtime removed (Step 10). REST STT/TTS is the active voice path.
import { PanelVoiceClient, createBolnaWebCall, type VoiceClientEvent } from "../voice/bolna-call";
type CallState = "idle" | "connecting" | "ringing" | "in-call" | "ended" | "error";
import { createBrowserSpeechMonitor } from "../voice/ducking";
import {
  callEndNotice,
  panelActionForCallEnd,
  panelActionForCallState,
  panelActionForVoiceError,
  voiceNoticeForError,
  voiceOrbScale,
} from "../voice/voice-events";

const DEFAULT_BACKEND_ORIGIN = "http://localhost:3000";
const BACKEND_ORIGIN_KEY = "disha.web.origin";

interface PageContext {
  tabId: number | null;
  title: string;
  url: string;
  signature?: string;
}

interface SnapshotInfo {
  signature: string;
  candidates: number;
  bytes: number;
  truncated: boolean;
}

const STATE_BUTTONS: Array<{
  state: PanelState;
  label: string;
  action: PanelAction;
}> = [
  { state: "idle", label: "Idle", action: { type: "reset" } },
  { state: "listening", label: "Listening", action: { type: "voice:start" } },
  { state: "thinking", label: "Thinking", action: { type: "think" } },
  { state: "speaking", label: "Speaking", action: { type: "speak" } },
  { state: "error", label: "Error", action: { type: "error" } },
  { state: "text-only", label: "Text only", action: { type: "text" } },
];

function writeString(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
}

function floatTo16BitPCM(view: DataView, offset: number, input: Float32Array): void {
  for (let i = 0; i < input.length; i += 1) {
    const s = Math.max(-1, Math.min(1, input[i] ?? 0));
    view.setInt16(offset + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
}

function resampleToMono16k(buffer: AudioBuffer): Float32Array {
  const targetRate = 16000;
  const sourceRate = buffer.sampleRate;
  const length = Math.max(1, Math.round(buffer.duration * targetRate));
  const out = new Float32Array(length);
  const channels = buffer.numberOfChannels;
  for (let i = 0; i < length; i += 1) {
    const start = Math.floor((i * sourceRate) / targetRate);
    const end = Math.min(buffer.length, Math.floor(((i + 1) * sourceRate) / targetRate) + 1);
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      let sample = 0;
      for (let c = 0; c < channels; c += 1) sample += buffer.getChannelData(c)[j] ?? 0;
      sum += sample / channels;
      count += 1;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

function encodeWav(buffer: AudioBuffer): ArrayBuffer {
  const samples = resampleToMono16k(buffer);
  const dataLength = samples.length * 2;
  const out = new ArrayBuffer(44 + dataLength);
  const view = new DataView(out);
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 16000 * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataLength, true);
  floatTo16BitPCM(view, 44, samples);
  return out;
}

async function blobToWav16k(blob: Blob): Promise<Blob> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const wav = encodeWav(audioBuffer);
    return new Blob([wav], { type: "audio/wav" });
  } finally {
    await audioCtx.close().catch(() => undefined);
  }
}

function normalizeBackendOrigin(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return DEFAULT_BACKEND_ORIGIN;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return DEFAULT_BACKEND_ORIGIN;
    }
    return url.origin;
  } catch {
    return DEFAULT_BACKEND_ORIGIN;
  }
}

function readBackendOrigin(): string {
  try {
    return normalizeBackendOrigin(
      localStorage.getItem(BACKEND_ORIGIN_KEY) ?? DEFAULT_BACKEND_ORIGIN,
    );
  } catch {
    return DEFAULT_BACKEND_ORIGIN;
  }
}

function postPanelMessage(port: ChromePort, message: PanelToWorker): boolean {
  const parsed = PanelToWorkerSchema.safeParse(message);
  if (!parsed.success) {
    return false;
  }
  try {
    port.postMessage(parsed.data);
    return true;
  } catch {
    return false;
  }
}

export function App() {
  const [state, dispatch] = useReducer(panelStateReducer, "idle");
  const [language, setLanguage] = useState<PanelLanguage>("en");
  const [micConsent, setMicConsent] = useState(false);
  const [typed, setTyped] = useState("");
  const [pendingClick, setPendingClick] = useState<{ targetId: string; label: string; turnId: string } | null>(null);
  const [autoClickApproved, setAutoClickApproved] = useState(false);
  const autoClickApprovedRef = useRef(false);
  useEffect(() => { autoClickApprovedRef.current = autoClickApproved; }, [autoClickApproved]);
  const [sentText, setSentText] = useState("");
  const [sessionId] = useState(() => createPrefixedId("disha"));
  const [context, setContext] = useState<PageContext>({
    tabId: null,
    title: "",
    url: "",
  });
  const [snapshotInfo, setSnapshotInfo] = useState<SnapshotInfo | null>(null);
  const [notice, setNotice] = useState("");
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [backendOriginInput, setBackendOriginInput] = useState(readBackendOrigin);
  const [backendOrigin, setBackendOrigin] = useState(() =>
    normalizeBackendOrigin(backendOriginInput),
  );
  const [callState, setCallState] = useState<CallState>("idle");
  const [callNotice, setCallNotice] = useState("");
  const [orbLevel, setOrbLevel] = useState(0);
  const [ducked, setDucked] = useState(false);
  const [interruptions, setInterruptions] = useState(0);
  const [runId, setRunId] = useState<string | null>(null);
  const runIdRef = useRef<string | null>(null);
  const [turnState, setTurnState] = useState<TurnState>("idle");
  const [traceEvents, setTraceEvents] = useState<TurnTraceEvent[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentTurnRef = useRef<string | null>(null);
  const turnMachineRef = useRef(createTurnStateMachine());
  const traceSinkRef = useRef<{ origin: string; sink: TraceSink } | null>(null);
  const inspectStartedAtRef = useRef<number | null>(null);
  const lastAgentSpeechAtRef = useRef<number | null>(null);
  const portRef = useRef<ChromePort | null>(null);
  const pendingIntentRef = useRef<string | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const runPlanRef = useRef<((intent: string, snapshot: unknown) => Promise<void>) | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const realtimeSttRef = useRef<RealtimeSttClient | null>(null);
  const realtimeTtsRef = useRef<RealtimeTtsClient | null>(null);
  const lastIntentRef = useRef<string>("");
  const lastCandidateNamesRef = useRef<string[]>([]);
  const lastGreetedSignatureRef = useRef<string>("");
  const inspectRequestedRef = useRef(false);
  const guidanceRef = useRef<GuidanceState>(createGuidanceState());
  const lastSnapshotRef = useRef<any>(null);
  const taskSeqRef = useRef(0);
  const activeTaskIdRef = useRef(0);
  const lastResultRef = useRef<string>("");
  const pendingTaskIdRef = useRef<number>(0);
  const lastTargetIdRef = useRef<string | null>(null);
  const lastAdvanceKeyRef = useRef<string>("");
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const autoAdvanceRef = useRef(true);
  const requestGuidanceRef = useRef<(intent: string) => void>(() => {});
  const connectedRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const voiceRef = useRef<PanelVoiceClient | null>(null);
  const voiceErrorRef = useRef(false);

  useEffect(() => {
    runIdRef.current = runId;
  }, [runId]);

  const emitTrace = useCallback(
    (
      stage: TraceStage,
      outcome: TraceOutcome,
      detail: string,
      extra: Partial<CreateTraceEventInput> = {},
    ): TurnTraceEvent => {
      const origin = normalizeBackendOrigin(backendOriginInput);
      if (!traceSinkRef.current || traceSinkRef.current.origin !== origin) {
        traceSinkRef.current = { origin, sink: createTraceSink(origin) };
      }
      const event = traceSinkRef.current.sink.emit({
        sessionId,
        source: "side-panel",
        stage,
        outcome,
        detail,
        ...extra,
      });
      setTraceEvents((previous) => [...previous.slice(-59), event]);
      return event;
    },
    [backendOriginInput, sessionId],
  );

  const transitionTurn = useCallback(
    (action: TurnAction, detail: string): TurnState => {
      const next = turnMachineRef.current.dispatch(action);
      setTurnState(next);
      emitTrace("state", "info", detail, {
        turnId: currentTurnRef.current ?? undefined,
        runId: runIdRef.current ?? undefined,
      });
      return next;
    },
    [emitTrace],
  );

  useEffect(() => {
    let api;
    try {
      api = getChrome();
    } catch {
      setNotice("Chrome extension APIs are unavailable in this view.");
      return;
    }

    let disposed = false;
    const port = api.runtime.connect({ name: PANEL_PORT_NAME });
    portRef.current = port;
    connectedRef.current = true;

    const onDisconnect = (): void => {
      if (disposed) {
        return;
      }
      connectedRef.current = false;
      if (portRef.current === port) {
        portRef.current = null;
      }
      if (reconnectAttemptsRef.current < 3) {
        reconnectAttemptsRef.current += 1;
        setConnectionAttempt((attempt) => attempt + 1);
      } else {
        setNotice("The background worker is unavailable. Reopen the panel to retry.");
      }
    };

    const onMessage = (raw: unknown): void => {
      const parsed = WorkerToPanelSchema.safeParse(raw);
      if (!parsed.success) {
        return;
      }
      const message = parsed.data;
      if (message.type === "panel:context") {
        reconnectAttemptsRef.current = 0;
        setContext({
          tabId: message.tabId,
          title: message.title,
          url: message.url,
        });
        return;
      }
      if (message.type === "panel:page-state") {
        setContext((previous) => {
          const changed = Boolean(previous.signature && previous.signature !== message.signature);
          const g = guidanceRef.current;
          if (changed && g.active && g.awaitingUserAction) {
            console.info("[disha-guidance] page-state change detected; requesting snapshot to verify/advance", { from: previous.signature, to: message.signature });
            pendingTaskIdRef.current = activeTaskIdRef.current;
            pendingIntentRef.current = "__GUIDANCE_ADVANCE__";
            setTimeout(() => inspectPage(), 400);
          }
          return {
            ...previous,
            signature: message.signature,
            url: message.url,
          };
        });
        return;
      }

      const response = message.response;
      const bridgeDurationMs =
        inspectStartedAtRef.current === null
          ? undefined
          : performance.now() - inspectStartedAtRef.current;
      if (response.method === "page_click") {
        console.info("[disha-voice] page_click response", response);
        if (!response.ok) {
          emitTrace("bridge", "failure", response.error.code, {
            turnId: response.turnId,
            method: response.method,
            durationMs: bridgeDurationMs,
            firstTry: false,
          });
          setNotice(response.error.message);
          return;
        }
        setNotice("Clicked. If the page changed, I’ll guide the next step.");
        return;
      }
      if (!response.ok) {
        emitTrace("bridge", "failure", response.error.code, {
          turnId: response.turnId,
          method: response.method,
          durationMs: bridgeDurationMs,
          firstTry: false,
        });
        inspectStartedAtRef.current = null;
        setNotice(response.error.message);
        setSnapshotInfo(null);
        dispatch({ type: "error" });
        transitionTurn({ type: "problem" }, "bridge-failure");
        return;
      }
      if (response.method !== "page_snapshot") {
        return;
      }
      const parsedSnapshot = PageSnapshotResponseSchema.safeParse(response);
      if (!parsedSnapshot.success) {
        emitTrace("bridge", "failure", "invalid-snapshot", {
          turnId: response.turnId,
          method: response.method,
          durationMs: bridgeDurationMs,
          firstTry: false,
        });
        inspectStartedAtRef.current = null;
        setNotice("The page returned an invalid snapshot.");
        dispatch({ type: "error" });
        transitionTurn({ type: "problem" }, "invalid-snapshot");
        return;
      }
      if (
        currentTurnRef.current !== null &&
        response.turnId !== currentTurnRef.current
      ) {
        return;
      }
      emitTrace("bridge", "success", "live-snapshot-ok", {
        turnId: response.turnId,
        method: "page_snapshot",
        durationMs: bridgeDurationMs,
        firstTry: true,
      });
      inspectStartedAtRef.current = null;
      const snapshot = parsedSnapshot.data.snapshot;
      const snapshotBytes = new TextEncoder().encode(JSON.stringify(snapshot)).length;
      setSnapshotInfo({
        signature: snapshot.signature,
        candidates: snapshot.candidates.length,
        bytes: snapshotBytes,
        truncated: snapshot.truncated,
      });
      lastCandidateNamesRef.current = snapshot.candidates.map((c) => String(c.name || "")).filter(Boolean).slice(0, 200);
      lastSnapshotRef.current = snapshot;
      console.info("[disha-debug] snapshot", {
        url: snapshot.url,
        title: snapshot.title,
        signature: snapshot.signature,
        candidates: snapshot.candidates.length,
        bytes: snapshotBytes,
        truncated: snapshot.truncated,
        textLength: snapshot.text?.length ?? 0,
        textPreview: (snapshot.text ?? "").slice(0, 400),
        candidateSummary: snapshot.candidates.map((c) => ({ id: c.id, role: c.role, name: c.name, sensitive: c.sensitive, visible: c.visible })),
      });
      setNotice("");
      const pendingIntent = pendingIntentRef.current;
      if (pendingIntent) {
        pendingIntentRef.current = null;
        const taskId = pendingTaskIdRef.current || activeTaskIdRef.current;
        if (isStaleTask(taskId)) {
          console.info("[disha-task] ignoring stale snapshot result", { taskId, active: activeTaskIdRef.current });
          return;
        }
        if (pendingIntent === "__GUIDANCE_ADVANCE__") {
          console.info("[disha-guidance] snapshot received for advance/verify");
          void advanceGuidanceAfterPageChange(snapshot);
        } else if (pendingIntent === "__GUIDANCE_REGROUND__") {
          console.info("[disha-guidance] snapshot received for reground retry", { signature: snapshot.signature, candidates: snapshot.candidates?.length, taskId });
          void narrateGuidanceStep(snapshot, taskId);
        } else {
          console.info("[disha-voice] snapshot received -> guidance loop", { pendingIntent, signature: snapshot.signature, candidates: snapshot.candidates?.length, taskId });
          void startGuidanceTask(pendingIntent, snapshot, taskId);
        }
      } else {
        const shouldAsk = inspectRequestedRef.current || lastGreetedSignatureRef.current !== snapshot.signature;
        inspectRequestedRef.current = false;
        if (shouldAsk) {
          lastGreetedSignatureRef.current = snapshot.signature;
          const msg = buildPageIntro(snapshot as any, language);
          console.info("[disha-voice] page greeting", { signature: (snapshot as any)?.signature, title: (snapshot as any)?.title, url: (snapshot as any)?.url });
          setNotice(msg);
          void speakText(msg);
          dispatch({ type: "text" });
        } else {
          dispatch({ type: "speak" });
          transitionTurn({ type: "target-shown" }, "target-verified");
        }
      }
    };

    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(onDisconnect);
    postPanelMessage(port, {
      type: "panel:ready",
      sessionId,
      backendOrigin,
    });

    return () => {
      disposed = true;
      port.onMessage.removeListener(onMessage);
      port.onDisconnect.removeListener(onDisconnect);
      connectedRef.current = false;
      if (portRef.current === port) {
        portRef.current = null;
      }
      port.disconnect();
    };
  }, [
    sessionId,
    connectionAttempt,
    backendOrigin,
    emitTrace,
    transitionTurn,
  ]);

  useEffect(() => {
    const port = portRef.current;
    if (connectedRef.current && port) {
      postPanelMessage(port, { type: "panel:state", sessionId, state });
    }
  }, [sessionId, state]);

  useEffect(
    () => () => {
      const client = voiceRef.current;
      if (client) {
        void client.dispose();
      }
    },
    [],
  );

  const cancelPageWork = (turnId?: string): void => {
    const port = portRef.current;
    if (connectedRef.current && port) {
      postPanelMessage(port, {
        type: "panel:cancel",
        sessionId,
        ...(turnId === undefined ? {} : { turnId }),
        reason: "Caller interrupted stale page guidance.",
      });
    }
    const origin = normalizeBackendOrigin(backendOriginInput);
    void fetch(`${origin}/api/page/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        disha_session_id: sessionId,
        ...(turnId === undefined ? {} : { turnId }),
        reason: "Caller interrupted stale page guidance.",
      }),
    }).catch(() => undefined);
  };

  const beginNewTask = (reason: string): number => {
    taskSeqRef.current += 1;
    const taskId = taskSeqRef.current;
    activeTaskIdRef.current = taskId;
    pendingIntentRef.current = null;
    inspectRequestedRef.current = false;
    guidanceRef.current = createGuidanceState();
    setPendingClick(null);
    if (autoAdvanceTimerRef.current) { window.clearTimeout(autoAdvanceTimerRef.current); autoAdvanceTimerRef.current = null; }
    cancelPageWork(currentTurnRef.current ?? undefined);
    console.info("[disha-task] new task", { taskId, reason });
    return taskId;
  };
  const isStaleTask = (taskId: number): boolean => taskId !== activeTaskIdRef.current;

  const invalidateActiveTask = (reason: string): void => {
    activeTaskIdRef.current = taskSeqRef.current + 1000000; // invalidate any in-flight task
    pendingIntentRef.current = null;
    pendingTaskIdRef.current = 0;
    inspectRequestedRef.current = false;
    guidanceRef.current = createGuidanceState();
    setPendingClick(null);
    if (autoAdvanceTimerRef.current) { window.clearTimeout(autoAdvanceTimerRef.current); autoAdvanceTimerRef.current = null; }
    console.info("[disha-task] invalidated", { reason });
  };

  const handleBargeIn = (turnId?: string): void => {
    const stoppedAfterMs =
      lastAgentSpeechAtRef.current === null
        ? undefined
        : Date.now() - lastAgentSpeechAtRef.current;
    emitTrace(
      "interrupt",
      stoppedAfterMs === undefined || stoppedAfterMs < 1000
        ? "success"
        : "failure",
      "local-mic-barge-in",
      {
        ...(turnId === undefined ? {} : { turnId }),
        ...(stoppedAfterMs === undefined ? {} : { durationMs: stoppedAfterMs }),
        ...(runIdRef.current === null ? {} : { runId: runIdRef.current }),
      },
    );
    lastAgentSpeechAtRef.current = null;
    transitionTurn({ type: "barge-in" }, "barge-in");
    currentTurnRef.current = null;
    setSnapshotInfo(null);
    setInterruptions((count) => count + 1);
    setCallNotice(
      language === "hi"
        ? "à¤µà¥à¤¯à¤µà¤§à¤¾à¤¨ à¤®à¤¿à¤²à¤¾à¥¤ à¤ªà¥à¤°à¤¾à¤¨à¤¾ à¤ªà¥‡à¤œ à¤¨à¤¿à¤°à¥à¤¦à¥‡à¤¶ à¤°à¤¦à¥à¤¦ à¤•à¤° à¤¦à¤¿à¤¯à¤¾ à¤—à¤¯à¤¾à¥¤"
        : language === "bn"
          ? "à¦¬à¦¾à¦§à¦¾ à¦ªà¦¾à¦“à¦¯à¦¼à¦¾ à¦—à§‡à¦›à§‡à¥¤ à¦ªà§à¦°à§‹à¦¨à§‹ à¦ªà§‡à¦œ à¦¨à¦¿à¦°à§à¦¦à§‡à¦¶à¦¨à¦¾ à¦¬à¦¾à¦¤à¦¿à¦² à¦•à¦°à¦¾ à¦¹à¦¯à¦¼à§‡à¦›à§‡à¥¤"
          : "Interruption detected. Stale page guidance was cancelled.",
    );
    dispatch({ type: "interrupt" });
    invalidateActiveTask("barge-in");
    cancelPageWork(turnId);
  };

  const handleVoiceEvent = (event: VoiceClientEvent): void => {
    switch (event.type) {
      case "state-change":
        setCallState(event.state);
        emitTrace("call", "info", `sdk-state-${event.state}`, {
          ...(runIdRef.current === null ? {} : { runId: runIdRef.current }),
        });
        // A failed start emits `error`, then a `state-change` to `ended`.
        // Keep the honest error state visible instead of overwriting it.
        if (event.state === "ended" && voiceErrorRef.current) {
          return;
        }
        if (event.state === "ended") {
          transitionTurn({ type: "call-end" }, "call-ended");
        }
        dispatch(panelActionForCallState(event.state));
        return;
      case "media-permission":
        emitTrace("call", "success", "microphone-ready");
        setCallNotice("Microphone ready. You can speak now.");
        return;
      case "call-start": {
        const startedRunId = voiceRef.current?.runId ?? null;
        setCallNotice("");
        runIdRef.current = startedRunId;
        setRunId(startedRunId);
        emitTrace("call", "success", "web-call-started", {
          ...(startedRunId === null ? {} : { runId: startedRunId }),
        });
        emitTrace("stt", "unavailable", "web-call-sdk-does-not-expose-stt-timing");
        emitTrace("ack", "unavailable", "web-call-sdk-does-not-expose-pre-call-message");
        emitTrace("tts", "unavailable", "web-call-sdk-does-not-expose-first-audio");
        dispatch({ type: "call-state", state: "active" });
        return;
      }
      case "call-end":
        emitTrace("call", "info", `call-end-${event.reason}`, {
          ...(runIdRef.current === null ? {} : { runId: runIdRef.current }),
        });
        transitionTurn({ type: "call-end" }, "call-ended");
        setCallState("ended");
        setOrbLevel(0);
        setCallNotice(callEndNotice(event.reason));
        dispatch(panelActionForCallEnd());
        return;
      case "error":
        emitTrace("fallback", "failure", event.code, {
          ...(runIdRef.current === null ? {} : { runId: runIdRef.current }),
        });
        transitionTurn({ type: "problem" }, `voice-error-${event.code}`);
        voiceErrorRef.current = true;
        setCallState("ended");
        setOrbLevel(0);
        setCallNotice(voiceNoticeForError(event));
        dispatch(panelActionForVoiceError());
        return;
      case "volume-level":
        if (event.level > 0.02) {
          lastAgentSpeechAtRef.current = Date.now();
        }
        setOrbLevel(event.level);
        return;
      case "barge-in":
        handleBargeIn();
        return;
      case "ducking":
        setDucked(event.active);
        return;
    }
  };

  const startVoice = (): void => {
    if (!micConsent) {
      return;
    }
    const existing = voiceRef.current;
    if (existing && existing.state !== "idle" && existing.state !== "ended") {
      return;
    }

    const origin = normalizeBackendOrigin(backendOriginInput);
    setBackendOriginInput(origin);
    setBackendOrigin(origin);
    try {
      localStorage.setItem(BACKEND_ORIGIN_KEY, origin);
    } catch {
      // The panel still works with an in-memory origin.
    }

    voiceErrorRef.current = false;
    currentTurnRef.current = null;
    setNotice("");
    setCallNotice("");
    setOrbLevel(0);
    setDucked(false);
    runIdRef.current = null;
    setRunId(null);
    setCallState("connecting");
    dispatch({ type: "call-state", state: "connecting" });
    setTurnState(turnMachineRef.current.reset());
    emitTrace("call", "start", "voice-start-requested");
    transitionTurn({ type: "start" }, "voice-start");

    const client = new PanelVoiceClient({
      sessionUrl: `${origin}/api/bolna-session`,
      sessionId,
      language,
      createCall: createBolnaWebCall,
      onEvent: handleVoiceEvent,
      audioElement: audioRef.current ?? undefined,
      createSpeechMonitor: createBrowserSpeechMonitor,
      pageUrl: context.url || undefined,
      pageTitle: context.title || undefined,
    });
    voiceRef.current = client;

    // This call stays in the click handler: the SDK needs the browser's
    // user gesture to request the mic and start audio playback.
    void client.start().catch(() => {
      if (voiceErrorRef.current) {
        return;
      }
      voiceErrorRef.current = true;
      setCallNotice("The call could not be started. Try again or type instead.");
      dispatch({ type: "error" });
    });
  };

  const stopVoice = (): void => {
    const client = voiceRef.current;
    if (!client) {
      return;
    }
    void client.stop().catch(() => {
      setCallNotice("The call did not end cleanly. Reopen the panel to reset.");
      dispatch({ type: "error" });
    });
  };

  const buildPageIntro = (snapshot: any, lang: string): string => {
    const title = String(snapshot?.title || "").trim();
    const url = String(snapshot?.url || "").trim();
    let host = "";
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { host = ""; }
    const text = String(snapshot?.text || "").toLowerCase();
    const candidates = Array.isArray(snapshot?.candidates) ? snapshot.candidates : [];
    const hasForm = candidates.some((c: any) => ["textbox","searchbox","combobox","spinbutton","checkbox","radio"].includes(String(c?.role||"").toLowerCase()));
    const hasNav = candidates.some((c: any) => c?.region === "nav");
    const hasLogin = /login|sign in|sign up|password|otp|continue with/.test(text);
    const hasDashboard = /dashboard|overview|usage|credits|api key|billing|account/.test(text);
    const hasRepo = /repository|repositories|pull requests|issues|commits|github/.test(text + " " + url.toLowerCase());
    const hasSearch = /search|find|look up/.test(text) || candidates.some((c: any) => String(c?.role||"").toLowerCase()==="searchbox");
    const hasPricing = /pricing|plans|subscribe|buy|payment/.test(text);
    const place = title ? title : (host || "this page");
    const isHi = (lang || "").toLowerCase().startsWith("hi");
    const isBn = (lang || "").toLowerCase().startsWith("bn");

    const offers: string[] = [];
    if (hasRepo) offers.push(isHi ? "repositories/profile explore karna" : isBn ? "repository/profile dekha" : "explore repositories/profile");
    if (hasDashboard) offers.push(isHi ? "dashboard sections aur settings check karna" : isBn ? "dashboard section/settings dekha" : "check dashboard sections and settings");
    if (hasForm) offers.push(isHi ? "form/fields fill karne mein guide karna" : isBn ? "form/field bhorte guide kora" : "guide you through the form fields");
    if (hasSearch) offers.push(isHi ? "search/find karna" : isBn ? "search/khuje ber kora" : "find or search things");
    if (hasLogin) offers.push(isHi ? "login/signup steps samjhana" : isBn ? "login/signup step bujhiye deoa" : "walk through login/signup steps");
    if (hasPricing) offers.push(isHi ? "plans/pricing samajhna" : isBn ? "plan/pricing bojha" : "understand plans/pricing");
    if (hasNav && offers.length < 2) offers.push(isHi ? "page ke sections me navigate karna" : isBn ? "page er section e navigate kora" : "navigate sections on this page");
    if (offers.length === 0) offers.push(isHi ? "is page par aage ka step batana" : isBn ? "ei page e porer step bola" : "guide you on what to do next");

    const offerText = offers.slice(0, 3).join(", ");
    if (isHi) return "Main is page ko samajh gaya hoon: " + place + ". Yahan aap " + offerText + " kar sakte hain. Aap kya karna chahte hain?";
    if (isBn) return "Ami ei page ta bujhechi: " + place + ". Ekhane apni " + offerText + " korte paren. Apni ki korte chan?";
    return "I’ve got this page: " + place + (host && !title.includes(host) ? " (" + host + ")" : "") + ". You can " + offerText + " here. What do you want to do?";
  };

  const inspectPage = (opts?: { manual?: boolean; section?: "all"|"main"|"nav"|"dialog"|"aside"|"footer"|"form"; hint?: string }): void => {
    const port = portRef.current;
    if (!connectedRef.current || !port) {
      return;
    }
    const manual = opts?.manual === true;
    if (manual) {
      inspectRequestedRef.current = true;
      pendingIntentRef.current = null; // manual inspect should ask how to help
    } else if (!pendingIntentRef.current) {
      inspectRequestedRef.current = true;
    }
    const turnId = nextClientTurnId();
    const intentHint = (opts?.hint ?? pendingIntentRef.current ?? "").trim();
    const q = intentHint.toLowerCase();
    const inferredSection = opts?.section
      ?? (/\b(nav|menu|sidebar|header|tab|repositories|repository|profile|settings)\b/.test(q) ? "nav" : undefined)
      ?? (/\b(form|field|input|email|name|search|api key|password|otp|aadhaar|pan)\b/.test(q) ? "form" : undefined)
      ?? (/\b(dialog|popup|modal)\b/.test(q) ? "dialog" : undefined)
      ?? "all";
    const request = PageSnapshotRequestSchema.parse({
      method: "page_snapshot",
      disha_session_id: sessionId,
      turnId,
      reason: "Inspect the active page from the side panel",
      ...(intentHint && intentHint !== "__GUIDANCE_ADVANCE__" ? { hint: intentHint.slice(0, 120) } : {}),
      section: inferredSection,
    });
    currentTurnRef.current = turnId;
    inspectStartedAtRef.current = performance.now();
    emitTrace("bridge", "start", "page-snapshot-request", {
      turnId,
      method: "page_snapshot",
    });
    dispatch({ type: "think" });
    transitionTurn({ type: "turn-committed" }, "page-snapshot-requested");
    postPanelMessage(port, {
      type: "panel:bridge",
      sessionId,
      requestId: createPrefixedId("req"),
      request,
    });
  };

  const stopSpeaking = (): void => {
    try { realtimeTtsRef.current?.stop(); } catch {}
    realtimeTtsRef.current = null;
    const audio = ttsAudioRef.current;
    if (audio) {
      try { audio.pause(); audio.src = ""; } catch {}
    }
  };

  const speakText = async (text: string): Promise<void> => {
    const clean = text.trim();
    if (!clean) return;
    const origin = normalizeBackendOrigin(backendOriginInput);
    stopSpeaking();
    // Reliable REST TTS (Step 5) with barge-in support; realtime TTS WS is available behind the WS endpoint.
    try {
      const res = await fetch(`${origin}/api/voice/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, language }),
      });
      if (!res.ok) throw new Error(`tts-${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = ttsAudioRef.current ?? new Audio();
      ttsAudioRef.current = audio;
      audio.pause();
      audio.src = url;
      dispatch({ type: "speak" });
      void audio.play().catch(() => undefined);
      audio.onended = () => {
        URL.revokeObjectURL(url);
      };
    } catch (err) {
      console.warn("[disha-voice] TTS failed", err);
    }
  };

  const highlightTarget = (targetId: string, label: string): void => {
    const port = portRef.current;
    if (!port || !connectedRef.current) return;
    const turnId = currentTurnRef.current ?? createPrefixedId("turn");
    postPanelMessage(port, {
      type: "panel:bridge",
      sessionId,
      requestId: createPrefixedId("req"),
      request: {
        method: "page_highlight",
        disha_session_id: sessionId,
        turnId,
        id: targetId,
        tooltip: label,
        lang: language,
        durationMs: 15000,
      },
    });
  };

  const runPlanForIntent = async (intent: string, snapshot: unknown): Promise<void> => {
    const origin = normalizeBackendOrigin(backendOriginInput);
    const turnId = currentTurnRef.current ?? createPrefixedId("turn");
    dispatch({ type: "think" });
    console.info("[disha-voice] planning", { intent, turnId, snapshotSignature: (snapshot as any)?.signature, candidates: (snapshot as any)?.candidates?.length });
    try {
      const siteAdapter = matchSiteAdapter(String((snapshot as any)?.url ?? context.url ?? ""));
      const actionTag = classifyActionTag(intent, siteAdapter?.knownFlows ?? []);
      const flow = siteAdapter ? detectFlow(intent, String((snapshot as any)?.url ?? context.url ?? ""), siteAdapter.knownFlows) : null;
      const res = await fetch(`${origin}/api/page-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "page_plan",
          disha_session_id: sessionId,
          turnId,
          language,
          hint: intent,
          snapshot,
          userIntent: { rawQuery: intent || null, actionTag },
          ...(siteAdapter ? { site: { name: siteAdapter.name, match: String(siteAdapter.match), knownFlows: siteAdapter.knownFlows } } : {}),
          ...(flow ? { flow } : {}),
        }),
      });
      const plan = await res.json() as any;
      console.info("[disha-voice] plan response", { status: res.status, plan });
      const say = language === "hi" ? (plan.sayHi || plan.sayEn) : language === "bn" ? (plan.sayBn || plan.sayEn) : (plan.sayEn || plan.sayHi);
      const explicitClickIntent = /\b(click|press|tap|open|go back|back|submit|next|continue|select|choose)\b|क्लिक|दबाओ|दबाइए|दबाएं|खोलो|खोलिए|चुनो|चुनिए|चुनें|वापस|आगे|भेजो|जमा|चेक|स्टेटस|দেখুন|ক্লিক|চাপুন|টিপুন|খুলুন|ফিরে|পরের|জমা|চেক|স্ট্যাটাস/i.test(intent);
      let didAutoClick = false;
      if (plan?.targetId && plan?.notFound !== true) {
        lastTargetIdRef.current = plan.targetId;
        highlightTarget(plan.targetId, say || plan.evidence || "Next step");
        // Step 6: execute non-sensitive click actions only after user approval.
        const target = (snapshot as any)?.candidates?.find((c: any) => c?.id === plan.targetId);
        const sensitive = Boolean(target?.sensitive);
        const action = String(plan?.action ?? "").toLowerCase();
        const safeRole = ["button", "link", "tab", "menuitem", "checkbox", "radio", "switch"].includes(String(target?.role ?? "").toLowerCase());
        const shouldClick = !sensitive && (["click", "navigate", "submit"].includes(action) || ((action === "none" || action === "" ) && explicitClickIntent && safeRole));
        console.info("[disha-voice] action decision", { targetId: plan.targetId, action: plan?.action, sensitive, role: target?.role, explicitClickIntent, safeRole, shouldClick });
        if (shouldClick && autoClickApprovedRef.current) {
          const port = portRef.current;
          if (port && connectedRef.current) {
            console.info("[disha-voice] auto-click (approved)", { targetId: plan.targetId, turnId });
            didAutoClick = true;
            postPanelMessage(port, { type: "panel:bridge", sessionId, requestId: createPrefixedId("req"), request: { method: "page_click", disha_session_id: sessionId, turnId, id: plan.targetId } });
            setNotice((say || "") + " (Clicked automatically.)");
          } else {
            setNotice(say || "");
          }
        } else if (shouldClick) {
          const label = String(target?.name || plan?.evidence || "this button");
          setPendingClick({ targetId: plan.targetId, label, turnId });
          setNotice((say || "") + ` (Press "Confirm click" to proceed.)`);
          console.info("[disha-voice] click pending user approval", { targetId: plan.targetId, label });
        } else {
          setPendingClick(null);
          setNotice(say || "");
          console.info("[disha-voice] click not auto-sent (manual Click target available)");
        }
      } else {
        setPendingClick(null);
        console.info("[disha-voice] no target from plan", { notFound: plan?.notFound, evidence: plan?.evidence });
        // Fallback: if this was actually a general how-to query that slipped through, answer generally.
        const fallbackDecision = classifyIntent(intent, lastCandidateNamesRef.current);
        if (plan?.notFound && looksLikeHowTo(intent) && fallbackDecision.mode === "general_query") {
          console.info("[disha-intent] reroute not-found page_task -> general_query", { intent });
          setNotice("This sounds like a general question. Let me answer it.");
          await requestGeneralAnswer(intent);
          return;
        }
        setNotice(say || "Hey, I am not able to get it. You may check yourself.");
      }
      emitTrace("reasoner", plan?.notFound ? "failure" : "success", plan?.notFound ? "not-found" : "found", {
        turnId,
        detail: plan?.evidence,
        confidence: typeof plan?.confidence === "number" ? plan.confidence : undefined,
      });
      // Speak guidance for questions / normal guidance. Skip speech only when we actually auto-clicked a command.
      if (!didAutoClick) {
        await speakText(say || "");
      } else {
        console.info("[disha-voice] command auto-clicked; skipping spoken guidance", { intent });
      }
    } catch (err) {
      console.warn("[disha-voice] planning failed", err);
      setNotice("Could not get a plan. Check backend connection.");
      dispatch({ type: "error" });
      transitionTurn({ type: "problem" }, "plan-request-failed");
    }
  };
  runPlanRef.current = runPlanForIntent;

  const sendText = (): void => {
    const value = typed.trim();
    if (!value) {
      return;
    }
    stopSpeaking();
    beginNewTask("new-text-command");
    setSentText(value);
    setTyped("");
    dispatch({ type: "text" });
    requestGuidanceRef.current(value);
  };

  const narrateGuidanceStep = async (snapshot: any, taskId: number): Promise<void> => {
    const g = guidanceRef.current;
    if (isStaleTask(taskId) || !g.active || g.stepIndex >= g.steps.length) return;
    const step = g.steps[g.stepIndex];
    const grounded = groundSubGoal(step.subGoal, snapshot);
    if (!grounded) {
      // Strict: do not guess/click. Retry once with a focused section snapshot.
      if (g.reGroundFailures < 1) {
        g.reGroundFailures += 1;
        const q = step.subGoal.toLowerCase();
        const section = (/\b(nav|menu|sidebar|header|tab|repositories|repository|profile|settings)\b/.test(q) ? "nav"
          : /\b(form|field|input|search|api key|email|name)\b/.test(q) ? "form"
          : /\b(dialog|popup|modal)\b/.test(q) ? "dialog" : "main") as any;
        console.warn("[disha-guidance] no grounded target; retrying section snapshot", { subGoal: step.subGoal, section, taskId });
        pendingTaskIdRef.current = taskId;
        pendingIntentRef.current = "__GUIDANCE_REGROUND__";
        inspectPage({ section, hint: step.subGoal });
        return;
      }
      g.active = false;
      g.awaitingUserAction = false;
      g.lastGroundedTargetId = null;
      setPendingClick(null);
      lastResultRef.current = "not-found";
      console.warn("[disha-guidance] no grounded target after retry", { subGoal: step.subGoal, taskId });
      const msg = "Hey, I am not able to get it. You may check yourself.";
      setNotice(msg);
      await speakText(msg);
      return;
    }
    g.reGroundFailures = 0;
    g.lastGroundedTargetId = grounded.candidate.id;
    g.awaitingUserAction = true;
    g.lastSignature = computePageSignature(snapshot);
    const instruction = buildInstruction(g, grounded);
    console.info("[disha-guidance] narrate", { stepIndex: instruction.stepIndex, total: instruction.totalSteps, targetId: instruction.targetElementId, label: instruction.targetLabel, subGoal: step.subGoal, score: grounded.score });
    let autoClicked = false;
    if (instruction.targetElementId) {
      lastTargetIdRef.current = instruction.targetElementId;
      highlightTarget(instruction.targetElementId, instruction.targetLabel || "Next step");
      const target = (snapshot?.candidates ?? []).find((c: any) => c?.id === instruction.targetElementId);
      const role = String(target?.role || instruction.targetRole || "").toLowerCase();
      const isTypeTarget = ["textbox", "searchbox", "combobox", "spinbutton"].includes(role);
      const safeRole = ["button", "link", "tab", "menuitem", "checkbox", "radio", "switch"].includes(role);
      if (autoClickApprovedRef.current && safeRole && !isTypeTarget && !target?.sensitive) {
        const port = portRef.current;
        const turnId = currentTurnRef.current ?? createPrefixedId("turn");
        if (port && connectedRef.current) {
          autoClicked = true;
          g.awaitingUserAction = true;
          postPanelMessage(port, { type: "panel:bridge", sessionId, requestId: createPrefixedId("req"), request: { method: "page_click", disha_session_id: sessionId, turnId, id: instruction.targetElementId } });
          setNotice(instruction.instruction + " (Clicked automatically.)");
          console.info("[disha-guidance] auto-click (approved)", { targetId: instruction.targetElementId, name: target?.name });
        }
      } else if (safeRole && !isTypeTarget && !target?.sensitive) {
        const turnId = currentTurnRef.current ?? createPrefixedId("turn");
        setPendingClick({ targetId: instruction.targetElementId, label: instruction.targetLabel || "this element", turnId });
      } else {
        setPendingClick(null);
      }
    }
    if (isStaleTask(taskId)) return;
    if (!autoClicked) {
      setNotice(instruction.instruction + ((instruction.targetElementId && !autoClickApprovedRef.current) ? " (Press \"Confirm click\" to proceed.)" : ""));
      await speakText(instruction.instruction);
    } else {
      await speakText(instruction.instruction);
    }
  };

  const startGuidanceTask = async (task: string, snapshot: any, taskId: number): Promise<void> => {
    const origin = normalizeBackendOrigin(backendOriginInput);
    dispatch({ type: "think" });
    try {
      const res = await fetch(`${origin}/api/page-guidance-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: task, language, previous: { lastCommand: lastIntentRef.current, lastResult: lastResultRef.current }, snapshot: { url: snapshot?.url, title: snapshot?.title, text: snapshot?.text, candidates: snapshot?.candidates?.map((c: any)=>({role:c.role,name:c.name,region:c.region,sensitive:c.sensitive})) } }),
      });
      const plan = await res.json().catch(()=>null);
      console.info("[disha-guidance] plan", { status: res.status, plan });
      if (isStaleTask(taskId)) return;
      if (!res.ok || !plan) throw new Error("guidance plan failed");
      if (plan.mode === "general_query") { guidanceRef.current = createGuidanceState(); await requestGeneralAnswer(task, taskId); return; }
      const steps = Array.isArray(plan.steps) && plan.steps.length ? plan.steps : [{ stepId: "step-1", subGoal: task }];
      guidanceRef.current = { active: true, task, steps, stepIndex: 0, lastSignature: computePageSignature(snapshot), reGroundFailures: 0, awaitingUserAction: false, lastGroundedTargetId: null };
      await narrateGuidanceStep(snapshot, taskId);
    } catch (err) {
      if (isStaleTask(taskId)) return;
      console.warn("[disha-guidance] start failed", err);
      await runPlanRef.current?.(task, snapshot);
    }
  };

  const advanceGuidanceAfterPageChange = async (snapshot: any): Promise<void> => {
    const g = guidanceRef.current;
    const taskId = activeTaskIdRef.current;
    if (isStaleTask(taskId) || !g.active) return;
    const sig = computePageSignature(snapshot);
    if (sig === g.lastSignature) return;
    console.info("[disha-guidance] page changed, advancing", { from: g.stepIndex, total: g.steps.length });
    g.stepIndex += 1; g.reGroundFailures = 0; g.awaitingUserAction = false;
    if (g.stepIndex >= g.steps.length) { g.active = false; lastResultRef.current = "completed"; const msg = "Done. That was the last step."; setNotice(msg); await speakText(msg); return; }
    await narrateGuidanceStep(snapshot, taskId);
  };

  async function requestGeneralAnswer(query: string, taskId = activeTaskIdRef.current): Promise<void> {
    const origin = normalizeBackendOrigin(backendOriginInput);
    const turnId = createPrefixedId("turn");
    currentTurnRef.current = turnId;
    dispatch({ type: "think" });
    console.info("[disha-intent] route", { mode: "general_query", query });
    try {
      const res = await fetch(`${origin}/api/general-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, language }),
      });
      const data = await res.json().catch(() => ({} as any)) as any;
      const answer = String(data?.answer ?? "").trim();
      if (!res.ok || !answer) throw new Error(String(data?.error ?? "General answer failed"));
      setNotice(answer);
      await speakText(answer);
      dispatch({ type: "text" });
    } catch (err) {
      console.warn("[disha-general] failed", err);
      setNotice("I couldn't answer that right now. Please try again.");
      dispatch({ type: "error" });
    }
  }

  const requestGuidance = (intent: string): void => {
    const clean = intent.trim();
    if (!clean) return;
    const decision = classifyIntent(clean, lastCandidateNamesRef.current);
    console.info("[disha-intent] classify", { query: clean, ...decision, taskId: activeTaskIdRef.current || taskSeqRef.current + 1 });
    lastIntentRef.current = clean;
    // Ensure task id exists (text/voice normally create it; this is a safety net).
    if (activeTaskIdRef.current === 0) beginNewTask("command");
    const taskId = activeTaskIdRef.current;
    if (decision.mode === "general_query") {
      pendingIntentRef.current = null;
      pendingTaskIdRef.current = 0;
      void requestGeneralAnswer(clean, taskId);
      return;
    }
    pendingTaskIdRef.current = taskId;
    pendingIntentRef.current = clean;
    inspectPage();
  };
  requestGuidanceRef.current = requestGuidance;
  autoAdvanceRef.current = autoAdvance;

  const startRecording = async (): Promise<void> => {
    if (isRecording) {
      // If user taps again, treat as interruption/restart.
      stopRecording();
    }
    // Barge-in: stop TTS immediately and cancel stale turn.
    stopSpeaking();
    beginNewTask("voice-barge-in");
    const origin = normalizeBackendOrigin(backendOriginInput);

    // Reliable REST STT path (Step 6/5). Realtime WS STT exists but is best-effort.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsRecording(false);
        const rawBlob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        recordedChunksRef.current = [];
        if (rawBlob.size < 1000) return;
        dispatch({ type: "think" });
        try {
          const wavBlob = await blobToWav16k(rawBlob);
          console.info("[disha-voice] converted audio", { rawBytes: rawBlob.size, rawType: rawBlob.type, wavBytes: wavBlob.size });
          const fd = new FormData();
          fd.append("file", wavBlob, "speech.wav");
          fd.append("language", language);
          console.info("[disha-voice] sending STT", { origin, language, bytes: wavBlob.size, type: wavBlob.type });
          const res = await fetch(`${origin}/api/voice/stt`, { method: "POST", body: fd });
          const data = await res.json().catch(() => ({})) as any;
          console.info("[disha-voice] STT response", { status: res.status, data });
          if (!res.ok) {
            const msg = typeof (data as any)?.error?.message === "string" ? (data as any).error.message : `STT failed (${res.status})`;
            throw new Error(msg);
          }
          const transcript = String((data as any)?.transcript ?? "").trim();
          if (!transcript) {
            setNotice("I couldn't hear that clearly. Please try again.");
            dispatch({ type: "error" });
            return;
          }
          setSentText(transcript);
          setNotice(`Heard: ${transcript}`);
          console.info("[disha-voice] transcript -> guidance", { transcript });
          requestGuidance(transcript);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Voice input failed.";
          setNotice(`Voice input failed: ${msg}`);
          dispatch({ type: "error" });
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      dispatch({ type: "voice:start" });
      setNotice(`Listening (${language === "hi" ? "Hindi" : language === "bn" ? "Bengali" : "English"})...`);
    } catch {
      setNotice("Microphone permission was blocked.");
      dispatch({ type: "error" });
    }
  };

  const stopRecording = (): void => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch {}
    }
    setIsRecording(false);
  };

  const confirmPendingClick = (): void => {
    const pending = pendingClick;
    const port = portRef.current;
    if (!pending || !port || !connectedRef.current) return;
    setPendingClick(null);
    postPanelMessage(port, {
      type: "panel:bridge",
      sessionId,
      requestId: createPrefixedId("req"),
      request: { method: "page_click", disha_session_id: sessionId, turnId: pending.turnId, id: pending.targetId },
    });
    setNotice(`Clicked: ${pending.label}`);
  };

  const reset = (): void => {
    currentTurnRef.current = null;
    inspectStartedAtRef.current = null;
    lastAgentSpeechAtRef.current = null;
    pendingIntentRef.current = null;
    inspectRequestedRef.current = false;
    setPendingClick(null);
    guidanceRef.current = createGuidanceState();
    lastTargetIdRef.current = null;
    lastAdvanceKeyRef.current = "";
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    stopSpeaking();
    try { realtimeSttRef.current?.cleanup(); } catch {}
    realtimeSttRef.current = null;
    setSentText("");
    setTyped("");
    setNotice("");
    dispatch({ type: "reset" });
    setTurnState(turnMachineRef.current.reset());
    emitTrace("state", "info", "panel-reset");
  };

  const copy = panelStateCopy(state, language);
  const sessionUrl = `${backendOrigin}/api/bolna-session`;
  const callInProgress = callState !== "idle" && callState !== "ended";
  const localToolOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/i.test(
    backendOrigin,
  );

  return (
    <main
      className="panel"
      data-state={state}
      data-turn-state={turnState}
      data-interruptions={interruptions}
    >
      <audio ref={audioRef} aria-hidden="true" />

      <header className="header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span className="material-symbols-outlined">explore</span>
          </div>
          <div>
            <p className="brand-name">Disha</p>
            <p className="brand-sub">Your guide on government websites</p>
          </div>
        </div>
        <div className="language" aria-label="Language">
          <button
            type="button"
            className="lang-chip"
            aria-pressed={language === "en"}
            onClick={() => setLanguage("en")}
          >
            English
          </button>
          <button
            type="button"
            className="lang-chip"
            aria-pressed={language === "hi"}
            onClick={() => setLanguage("hi")}
          >
            हिंदी
          </button>
          <button
            type="button"
            className="lang-chip"
            aria-pressed={language === "bn"}
            onClick={() => setLanguage("bn")}
          >
            বাংলা
          </button>
        </div>
      </header>

      <div className="context-bar">
        <div className="context-left">
          <span className="dot" aria-hidden="true" />
          <span className="context-url" title={context.title || "No page detected"}>
            {context.title || "No page detected"}
          </span>
        </div>
        <span className="context-status">
          {state === "error" ? "Needs attention" : turnState !== "idle" ? "Working" : "Ready to guide"}
        </span>
      </div>

      <div className="content">
        <section className="hero" aria-live="polite">
          <div className="hero-top">
            <span className="step-pill">
              {turnState === "idle" ? "Ready" : turnState.replace(/-/g, " ")}
            </span>
            <div className="voice-badge">
              <div
                className="orb"
                data-testid="voice-orb"
                data-ducked={ducked}
                style={{ transform: `scale(${voiceOrbScale(orbLevel)})` }}
              />
              <span data-testid="call-state">{callState}</span>
            </div>
          </div>

          <div className="status-copy" data-testid="panel-state">
            <strong>{copy.title}</strong>
            <span>{copy.detail}</span>
          </div>

          <div className="btn-row">
            <button type="button" className="btn btn-primary" onClick={() => inspectPage({ manual: true })}>
              <span className="material-symbols-outlined" aria-hidden="true">travel_explore</span>
              Inspect page
            </button>
            {pendingClick ? (
              <button type="button" className="btn btn-primary" onClick={confirmPendingClick}>
                Confirm click
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const intent = lastIntentRef.current || sentText || typed;
                if (intent) requestGuidance(intent);
              }}
            >
              Next
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const intent = lastIntentRef.current || sentText;
                if (intent) requestGuidance(intent);
              }}
            >
              Replay
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const targetId = lastTargetIdRef.current;
                const port = portRef.current;
                if (!targetId || !port || !connectedRef.current) {
                  setNotice("No highlighted target to click.");
                  return;
                }
                const turnId = currentTurnRef.current ?? createPrefixedId("turn");
                postPanelMessage(port, {
                  type: "panel:bridge",
                  sessionId,
                  requestId: createPrefixedId("req"),
                  request: {
                    method: "page_click",
                    disha_session_id: sessionId,
                    turnId,
                    id: targetId,
                  },
                });
              }}
            >
              Click target
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (autoAdvanceTimerRef.current) {
                  window.clearTimeout(autoAdvanceTimerRef.current);
                  autoAdvanceTimerRef.current = null;
                }
                stopSpeaking();
                try { realtimeSttRef.current?.cleanup(); } catch {}
                realtimeSttRef.current = null;
                cancelPageWork(currentTurnRef.current ?? undefined);
                setNotice("Stopped.");
              }}
            >
              Stop
            </button>
            <button type="button" className="btn btn-secondary" onClick={reset}>
              Reset
            </button>
          </div>
          <label className="consent" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={autoClickApproved}
              onChange={(event) => setAutoClickApproved(event.target.checked)}
            />
            <span>Allow Disha to auto-click safe page actions (no credentials/filling)</span>
          </label>
          <label className="consent" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={(e) => {
                setAutoAdvance(e.target.checked);
                autoAdvanceRef.current = e.target.checked;
              }}
            />
            <span>Auto-advance after actions/page changes</span>
          </label>
          <p className="meta" data-testid="page-context" style={{ marginTop: 0 }}>
            {context.title || "No page detected"}
          </p>
        </section>

        <section className="card">
          <p className="section-label">What do you want to do on this page?</p>
          <div className="input-row">
            <input
              className="input"
              aria-label="Type your question"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="e.g. Where is the status button?"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  sendText();
                }
              }}
            />
            <button type="button" className="btn btn-primary" onClick={sendText}>
              Send
            </button>
          </div>
          <div className="chips" style={{ marginTop: 10 }}>
            {[
              "What can I do on this page?",
              "Where do I click next?",
              "Check application status",
            ].map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="suggest-chip"
                onClick={() => {
                  setTyped(suggestion);
                  setSentText(suggestion);
                  dispatch({ type: "text" });
                  requestGuidance(suggestion);
                }}
              >
                {suggestion}
              </button>
            ))}
          </div>
          {sentText ? (
            <p className="sent" data-testid="sent-text">
              You typed: {sentText}
            </p>
          ) : null}
          <p className="meta">Type a request for now. Voice and live guidance will connect in the next steps.</p>
        </section>

        <section className="card">
          <p className="section-label">Voice (beta)</p>
          <p className="meta" data-testid="privacy-disclosure" style={{ marginTop: 0 }}>
            {PRIVACY_DISCLOSURE[language]}
          </p>
          <label className="consent" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={micConsent}
              onChange={(event) => setMicConsent(event.target.checked)}
            />
            <span>I allow Disha to use the microphone for this session.</span>
          </label>
          <p className="meta" data-testid="voice-limit-disclosure">
            {VOICE_LIMIT_NOTICE[language]}
          </p>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="rest-record"
              disabled={!micConsent || isRecording}
              onClick={() => {
                void startRecording();
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">mic</span>
              Ask by voice
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!isRecording}
              onClick={() => {
                stopRecording();
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">stop_circle</span>
              Stop recording
            </button>
          </div>
          {isRecording ? <p className="meta" role="status">Listening... tap Stop recording when done.</p> : null}
          {runId ? (
            <p className="meta" data-testid="run-id">Run {runId}</p>
          ) : null}
          {callNotice ? (
            <p className="call-notice" role="alert" data-testid="voice-notice">
              {callNotice}
            </p>
          ) : null}
          <p className="meta" data-testid="interruption-state">
            Interruptions {interruptions} · ducked {ducked ? "yes" : "no"}
          </p>
          <p className="meta" data-testid="captions-disclosure">
            {CAPTIONS_NOTICE[language]}
          </p>
        </section>

        <section className="card soft">
          <p className="section-label">Page details</p>
          <p className="page-name">{context.title || "No page detected"}</p>
          <p className="meta">
            {snapshotInfo
              ? `${snapshotInfo.candidates} candidates · ${snapshotInfo.bytes} bytes${snapshotInfo.truncated ? " · truncated" : ""}`
              : "No snapshot yet"}
          </p>
          {context.signature ? (
            <p className="meta">Signature {context.signature}</p>
          ) : null}
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              data-testid="simulate-interrupt"
              onClick={() => handleBargeIn(currentTurnRef.current ?? undefined)}
            >
              Simulate interrupt
            </button>
          </div>
        </section>

        {notice ? (
          <p className="notice error" role="alert">
            {notice}
          </p>
        ) : null}

        <details className="card soft" data-testid="dev-trace-overlay">
          <summary>Settings & dev trace</summary>
          <div style={{ marginTop: 12 }}>
            <label className="field-label" htmlFor="backend-origin">
              Next.js backend origin
            </label>
            <input
              id="backend-origin"
              className="input"
              aria-label="Disha backend origin"
              value={backendOriginInput}
              onChange={(event) => setBackendOriginInput(event.target.value)}
              onBlur={() => {
                const origin = normalizeBackendOrigin(backendOriginInput);
                setBackendOriginInput(origin);
                setBackendOrigin(origin);
              }}
              placeholder="http://localhost:3000"
            />
            <p className="meta">Mint endpoint: {sessionUrl}</p>
            {localToolOrigin ? (
              <p className="call-notice" data-testid="tool-origin-warning">
                If the hosted agent&apos;s page-tool URLs use this origin, Bolna&apos;s
                cloud cannot reach a localhost address. Publish the app over HTTPS and
                regenerate the agent with that public origin.
              </p>
            ) : null}
          </div>

          <div className="divider" style={{ margin: "14px 0" }} />
          <p className="section-label" style={{ marginBottom: 8 }}>State controls (debug)</p>
          <div className="btn-row">
            {STATE_BUTTONS.map((item) => (
              <button
                key={item.state}
                type="button"
                className={state === item.state ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                aria-pressed={state === item.state}
                onClick={() => dispatch(item.action)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <p className="meta" data-testid="turn-state" style={{ marginTop: 12 }}>
            Turn {turnState}
          </p>
          <pre className="meta" data-testid="trace-summary">
            {formatTraceSummary(traceEvents)}
          </pre>
          <ul className="trace-list" data-testid="trace-events">
            {traceEvents.slice(-8).map((event) => (
              <li key={`${event.ts}-${event.stage}-${event.turnId}`}>
                {event.stage} · {event.outcome}
                {event.durationMs === undefined ? "" : ` · ${Math.round(event.durationMs)} ms`}
              </li>
            ))}
          </ul>
        </details>
      </div>

      <footer className="footer">
        <span>Session {sessionId.slice(0, 12)}</span>
        <span>Disha side panel</span>
      </footer>
    </main>
  );
}



