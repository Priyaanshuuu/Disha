import type { CallState } from "@bolna/web-call";
import {
  PageSnapshotRequestSchema,
  PageSnapshotResponseSchema,
} from "@disha/shared";
import { useEffect, useReducer, useRef, useState } from "react";
import { CAPTIONS_NOTICE } from "../shell/captions";
import { getChrome, type ChromePort } from "../shell/chrome-api";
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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentTurnRef = useRef<string | null>(null);
  const portRef = useRef<ChromePort | null>(null);
  const connectedRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const voiceRef = useRef<PanelVoiceClient | null>(null);
  const voiceErrorRef = useRef(false);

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
      if (!response.ok) {
        setNotice(response.error.message);
        setSnapshotInfo(null);
        dispatch({ type: "error" });
        return;
      }
      if (response.method !== "page_snapshot") {
        return;
      }
      const parsedSnapshot = PageSnapshotResponseSchema.safeParse(response);
      if (!parsedSnapshot.success) {
        setNotice("The page returned an invalid snapshot.");
        dispatch({ type: "error" });
        return;
      }
      if (
        currentTurnRef.current !== null &&
        response.turnId !== currentTurnRef.current
      ) {
        return;
      }
      const snapshot = parsedSnapshot.data.snapshot;
      setSnapshotInfo({
        signature: snapshot.signature,
        candidates: snapshot.candidates.length,
        bytes: new TextEncoder().encode(JSON.stringify(snapshot)).length,
        truncated: snapshot.truncated,
      });
      setNotice("");
      dispatch({ type: "speak" });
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
  }, [sessionId, connectionAttempt, backendOrigin]);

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
        // A failed start emits `error`, then a `state-change` to `ended`.
        // Keep the honest error state visible instead of overwriting it.
        if (event.state === "ended" && voiceErrorRef.current) {
          return;
        }
        dispatch(panelActionForCallState(event.state));
        return;
      case "media-permission":
        setCallNotice("Microphone ready. You can speak now.");
        return;
      case "call-start":
        setCallNotice("");
        setRunId(voiceRef.current?.runId ?? null);
        dispatch({ type: "call-state", state: "active" });
        return;
      case "call-end":
        setCallState("ended");
        setOrbLevel(0);
        setCallNotice(callEndNotice(event.reason));
        dispatch(panelActionForCallEnd());
        return;
      case "error":
        voiceErrorRef.current = true;
        setCallState("ended");
        setOrbLevel(0);
        setCallNotice(voiceNoticeForError(event));
        dispatch(panelActionForVoiceError());
        return;
      case "volume-level":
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
    setRunId(null);
    setCallState("connecting");
    dispatch({ type: "call-state", state: "connecting" });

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
    const turnId = createPrefixedId("turn");
    const request = PageSnapshotRequestSchema.parse({
      method: "page_snapshot",
      disha_session_id: sessionId,
      turnId,
      reason: "Inspect the active page from the side panel",
    });
    currentTurnRef.current = turnId;
    dispatch({ type: "think" });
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
    setSentText("");
    setTyped("");
    setNotice("");
    dispatch({ type: "reset" });
  };

  const copy = panelStateCopy(state, language);
  const sessionUrl = `${backendOrigin}/api/bolna-session`;
  const callInProgress = callState !== "idle" && callState !== "ended";
  const localToolOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/i.test(
    backendOrigin,
  );

  return (
    <main className="panel" data-state={state} data-interruptions={interruptions}>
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
        <h2>Mic consent</h2>
        <label className="consent">
          <input
            type="checkbox"
            checked={micConsent}
            onChange={(event) => setMicConsent(event.target.checked)}
          />
          <span>I allow Disha to use the microphone for this session.</span>
        </label>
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

      <footer className="footer">Session {sessionId.slice(0, 12)}</footer>
    </main>
  );
}
