import {
  BolnaWebCall,
  type BolnaWebCallEvents,
  type BolnaWebCallOptions,
  type CallState,
  type ErrorCode,
} from "@bolna/web-call";
import type { PanelLanguage } from "../shell/state";
import {
  createBrowserSpeechMonitor,
  type CreateSpeechMonitor,
  type DuckableAudio,
  type SpeechMonitor,
  type SpeechMonitorHandlers,
} from "./ducking";

export type VoiceClientEvent =
  | { type: "state-change"; state: CallState }
  | { type: "media-permission" }
  | { type: "call-start" }
  | { type: "call-end"; reason: string }
  | {
      type: "error";
      code: ErrorCode;
      message: string;
      scope?: string;
    }
  | { type: "volume-level"; level: number }
  | { type: "barge-in"; source: "local-mic" }
  | { type: "ducking"; active: boolean };

export interface BolnaCallLike {
  on<K extends keyof BolnaWebCallEvents>(
    event: K,
    listener: BolnaWebCallEvents[K],
  ): this;
  off<K extends keyof BolnaWebCallEvents>(
    event: K,
    listener: BolnaWebCallEvents[K],
  ): this;
  start(options?: { userData?: Record<string, unknown> }): Promise<void>;
  stop(): Promise<void>;
  getState(): CallState;
  getRunId(): string | null;
}

export type CreateBolnaCall = (options: BolnaWebCallOptions) => BolnaCallLike;

/** A new instance is created for every call because SIP credentials are single-use. */
export const createBolnaWebCall: CreateBolnaCall = (options) =>
  new BolnaWebCall(options);

export interface PanelVoiceClientOptions {
  sessionUrl: string;
  sessionId: string;
  language: PanelLanguage;
  createCall: CreateBolnaCall;
  onEvent: (event: VoiceClientEvent) => void;
  audioElement?: DuckableAudio;
  createAudioElement?: () => DuckableAudio;
  createSpeechMonitor?: CreateSpeechMonitor;
  /** Active page context, used server-side to inject crawl hints at call time. */
  pageUrl?: string;
  pageTitle?: string;
}

const DUCKED_VOLUME = 0.18;
const AGENT_SPEAKING_LEVEL = 0.02;
const AGENT_SPEAKING_RECENCY_MS = 800;
const BARGE_IN_COOLDOWN_MS = 1_000;

/**
 * Thin, typed bridge from the SDK to our UI. The real call is created lazily so
 * `start()` can be invoked directly from the click handler that owns the user
 * gesture required for browser audio playback.
 */
export class PanelVoiceClient {
  private call: BolnaCallLike | null = null;
  private detachListeners: Array<() => void> = [];
  private audio: DuckableAudio | null = null;
  private monitor: SpeechMonitor | null = null;
  private lastAgentSpeechAt = 0;
  private lastBargeInAt = 0;

  constructor(private readonly options: PanelVoiceClientOptions) {}

  get state(): CallState {
    return this.call?.getState() ?? "idle";
  }

  get runId(): string | null {
    return this.call?.getRunId() ?? null;
  }

  private createAudioElement(): DuckableAudio {
    if (this.options.audioElement) {
      return this.options.audioElement;
    }
    if (this.options.createAudioElement) {
      return this.options.createAudioElement();
    }
    if (typeof document !== "undefined" && document.createElement) {
      const element = document.createElement("audio");
      element.autoplay = true;
      return element;
    }
    return { volume: 1 };
  }

  private restoreAudio(): void {
    if (!this.audio || this.audio.volume === 1) {
      return;
    }
    this.audio.volume = 1;
    this.options.onEvent({ type: "ducking", active: false });
  }

  private stopMonitor(): void {
    if (this.monitor) {
      this.monitor.stop();
      this.monitor = null;
    }
    this.lastAgentSpeechAt = 0;
    this.restoreAudio();
  }

  private handleLocalSpeech(): void {
    const agentSpeaking =
      this.lastAgentSpeechAt > 0 &&
      Date.now() - this.lastAgentSpeechAt < AGENT_SPEAKING_RECENCY_MS;
    if (!agentSpeaking || !this.audio) {
      return;
    }

    if (this.audio.volume !== DUCKED_VOLUME) {
      this.audio.volume = DUCKED_VOLUME;
      this.options.onEvent({ type: "ducking", active: true });
    }

    const now = Date.now();
    if (now - this.lastBargeInAt < BARGE_IN_COOLDOWN_MS) {
      return;
    }
    this.lastBargeInAt = now;
    this.options.onEvent({ type: "barge-in", source: "local-mic" });
  }

  private startMonitor(): void {
    const handlers: SpeechMonitorHandlers = {
      onSpeech: () => this.handleLocalSpeech(),
      onSilence: () => this.restoreAudio(),
    };
    const monitor = (
      this.options.createSpeechMonitor ?? createBrowserSpeechMonitor
    )(handlers);
    this.monitor = monitor;
    void monitor.start().catch(() => {
      // Ducking is best-effort; a denied second mic stream must not fail the call.
      if (this.monitor === monitor) {
        this.monitor = null;
      }
    });
  }

  async start(): Promise<void> {
    const audio = this.createAudioElement();
    audio.volume = 1;
    this.audio = audio;
    this.lastBargeInAt = 0;

    const call = this.options.createCall({
      sessionUrl: this.options.sessionUrl,
      audioElement: audio as HTMLAudioElement,
    });
    this.call = call;
    this.detachListeners = [];

    const attach = <K extends keyof BolnaWebCallEvents>(
      event: K,
      listener: BolnaWebCallEvents[K],
    ): void => {
      call.on(event, listener);
      this.detachListeners.push(() => call.off(event, listener));
    };

    attach("state-change", (state) => {
      if (state === "ended" || state === "idle") {
        this.stopMonitor();
      }
      this.options.onEvent({ type: "state-change", state });
    });
    attach("media-permission", () => {
      this.options.onEvent({ type: "media-permission" });
    });
    attach("call-start", () => {
      this.options.onEvent({ type: "call-start" });
    });
    attach("call-end", (info) => {
      this.stopMonitor();
      this.options.onEvent({ type: "call-end", reason: info.reason });
    });
    attach("error", (error) => {
      this.stopMonitor();
      this.options.onEvent({
        type: "error",
        code: error.code,
        message: error.message,
        ...(error.scope === undefined ? {} : { scope: error.scope }),
      });
    });
    attach("volume-level", (level) => {
      if (level > AGENT_SPEAKING_LEVEL) {
        this.lastAgentSpeechAt = Date.now();
      }
      this.options.onEvent({ type: "volume-level", level });
    });

    await call.start({
      userData: {
        disha_session_id: this.options.sessionId,
        agent_language: this.options.language,
        ...(this.options.pageUrl === undefined
          ? {}
          : { page_url: this.options.pageUrl }),
        ...(this.options.pageTitle === undefined
          ? {}
          : { page_title: this.options.pageTitle }),
      },
    });
    this.startMonitor();
  }

  async stop(): Promise<void> {
    if (!this.call) {
      return;
    }
    this.stopMonitor();
    await this.call.stop();
  }

  async dispose(): Promise<void> {
    this.stopMonitor();
    if (!this.call) {
      return;
    }
    try {
      await this.call.stop();
    } catch {
      // Teardown is best-effort; the panel is already going away.
    }
    for (const detach of this.detachListeners) {
      detach();
    }
    this.detachListeners = [];
    this.call = null;
  }
}
