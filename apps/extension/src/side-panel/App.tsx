import type { CallState } from "@bolna/web-call";
import {
  PageSnapshotRequestSchema,
  PageSnapshotResponseSchema,
  type TraceOutcome,
  type TraceStage,
  type TurnTraceEvent,
} from "@disha/shared";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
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
import {
  PanelVoiceClient,
  createBolnaWebCall,
  type VoiceClientEvent,
} from "../voice/bolna-call";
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
        setContext((previous) => ({
          ...previous,
          signature: message.signature,
          url: message.url,
        }));
        return;
      }

      const response = message.response;
      const bridgeDurationMs =
        inspectStartedAtRef.current === null
          ? undefined
          : performance.now() - inspectStartedAtRef.current;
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
      setSnapshotInfo({
        signature: snapshot.signature,
        candidates: snapshot.candidates.length,
        bytes: new TextEncoder().encode(JSON.stringify(snapshot)).length,
        truncated: snapshot.truncated,
      });
      setNotice("");
      dispatch({ type: "speak" });
      transitionTurn({ type: "target-shown" }, "target-verified");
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
        ? "व्यवधान मिला। पुराना पेज निर्देश रद्द कर दिया गया।"
        : language === "bn"
          ? "বাধা পাওয়া গেছে। পুরোনো পেজ নির্দেশনা বাতিল করা হয়েছে।"
          : "Interruption detected. Stale page guidance was cancelled.",
    );
    dispatch({ type: "interrupt" });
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

  const inspectPage = (): void => {
    const port = portRef.current;
    if (!connectedRef.current || !port) {
      return;
    }
    const turnId = nextClientTurnId();
    const request = PageSnapshotRequestSchema.parse({
      method: "page_snapshot",
      disha_session_id: sessionId,
      turnId,
      reason: "Inspect the active page from the side panel",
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

  const sendText = (): void => {
    const value = typed.trim();
    if (!value) {
      return;
    }
    setSentText(value);
    setTyped("");
    dispatch({ type: "text" });
  };

  const reset = (): void => {
    currentTurnRef.current = null;
    inspectStartedAtRef.current = null;
    lastAgentSpeechAtRef.current = null;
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
        <div>
          <h1>Disha</h1>
          <p>Your guide on government websites</p>
        </div>
        <div className="language" aria-label="Language">
          <button
            type="button"
            aria-pressed={language === "hi"}
            onClick={() => setLanguage("hi")}
          >
            हिंदी
          </button>
          <button
            type="button"
            aria-pressed={language === "en"}
            onClick={() => setLanguage("en")}
          >
            English
          </button>
          <button
            type="button"
            aria-pressed={language === "bn"}
            onClick={() => setLanguage("bn")}
          >
            বাংলা
          </button>
        </div>
      </header>

      <section className="status" role="status" aria-live="polite" data-testid="panel-state">
        <div className="status-copy">
          <strong>{copy.title}</strong>
          <span>{copy.detail}</span>
        </div>
        <div className="voice-badge">
          <div
            className="orb"
            data-testid="voice-orb"
            data-ducked={ducked}
            style={{ transform: `scale(${voiceOrbScale(orbLevel)})` }}
          />
          <span data-testid="call-state">{callState}</span>
        </div>
      </section>

      <section className="block">
        <h2>State controls</h2>
        <div className="state-grid">
          {STATE_BUTTONS.map((item) => (
            <button
              key={item.state}
              type="button"
              aria-pressed={state === item.state}
              onClick={() => dispatch(item.action)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <section className="block">
        <h2>Privacy</h2>
        <p className="meta" data-testid="privacy-disclosure">
          {PRIVACY_DISCLOSURE[language]}
        </p>
      </section>

      <section className="block">
        <h2>Mic consent</h2>
        <label className="consent">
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
        <div className="row">
          <button
            type="button"
            disabled={!micConsent || callInProgress}
            onClick={startVoice}
          >
            Start voice
          </button>
          <button
            type="button"
            disabled={!callInProgress}
            onClick={stopVoice}
          >
            Stop voice
          </button>
        </div>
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
      </section>

      <section className="block">
        <h2>Voice service</h2>
        <label className="field-label" htmlFor="backend-origin">
          Next.js backend origin
        </label>
        <input
          id="backend-origin"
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
      </section>

      <section className="block">
        <h2>Captions</h2>
        <p className="meta" data-testid="captions-disclosure">
          {CAPTIONS_NOTICE[language]}
        </p>
      </section>

      <section className="block">
        <h2>Type instead</h2>
        <div className="row">
          <input
            aria-label="Type your question"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="e.g. Where is the status button?"
          />
          <button type="button" onClick={sendText}>
            Send
          </button>
        </div>
        {sentText ? (
          <p className="sent" data-testid="sent-text">
            You typed: {sentText}
          </p>
        ) : null}
      </section>

      <section className="block">
        <h2>Page</h2>
        <div className="row">
          <button type="button" onClick={inspectPage}>
            Inspect page
          </button>
          <button
            type="button"
            data-testid="simulate-interrupt"
            onClick={() => handleBargeIn(currentTurnRef.current ?? undefined)}
          >
            Simulate interrupt
          </button>
          <button type="button" onClick={reset}>
            Reset
          </button>
        </div>
        <p className="page-name" data-testid="page-context">
          {context.title || "No page detected"}
        </p>
        <p className="meta">
          {snapshotInfo
            ? `${snapshotInfo.candidates} candidates · ${snapshotInfo.bytes} bytes${snapshotInfo.truncated ? " · truncated" : ""}`
            : "No snapshot yet"}
        </p>
        {context.signature ? (
          <p className="meta">Signature {context.signature}</p>
        ) : null}
      </section>

      {notice ? (
        <p className="notice" role="alert">
          {notice}
        </p>
      ) : null}

      <details className="block" data-testid="dev-trace-overlay">
        <summary>Dev trace</summary>
        <p className="meta" data-testid="turn-state">
          Turn {turnState}
        </p>
        <pre className="meta" data-testid="trace-summary">
          {formatTraceSummary(traceEvents)}
        </pre>
        <ul className="meta" data-testid="trace-events">
          {traceEvents.slice(-8).map((event) => (
            <li key={`${event.ts}-${event.stage}-${event.turnId}`}>
              {event.stage} · {event.outcome}
              {event.durationMs === undefined ? "" : ` · ${Math.round(event.durationMs)} ms`}
            </li>
          ))}
        </ul>
      </details>

      <footer className="footer">Session {sessionId.slice(0, 12)}</footer>
    </main>
  );
}
