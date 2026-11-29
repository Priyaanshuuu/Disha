import {
  BolnaWebCall,
  type BolnaWebCallEvents,
  type BolnaWebCallOptions,
  type CallState,
  type ErrorCode,
} from "@bolna/web-call";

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
  | { type: "volume-level"; level: number };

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
  language: "hi" | "en";
  createCall: CreateBolnaCall;
  onEvent: (event: VoiceClientEvent) => void;
}

/**
 * Thin, typed bridge from the SDK to our UI. The real call is created lazily so
 * `start()` can be invoked directly from the click handler that owns the user
 * gesture required for browser audio playback.
 */
export class PanelVoiceClient {
  private call: BolnaCallLike | null = null;
  private detachListeners: Array<() => void> = [];

  constructor(private readonly options: PanelVoiceClientOptions) {}

  get state(): CallState {
    return this.call?.getState() ?? "idle";
  }

  get runId(): string | null {
    return this.call?.getRunId() ?? null;
  }

  async start(): Promise<void> {
    const call = this.options.createCall({
      sessionUrl: this.options.sessionUrl,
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
      this.options.onEvent({ type: "state-change", state });
    });
    attach("media-permission", () => {
      this.options.onEvent({ type: "media-permission" });
    });
    attach("call-start", () => {
      this.options.onEvent({ type: "call-start" });
    });
    attach("call-end", (info) => {
      this.options.onEvent({ type: "call-end", reason: info.reason });
    });
    attach("error", (error) => {
      this.options.onEvent({
        type: "error",
        code: error.code,
        message: error.message,
        ...(error.scope === undefined ? {} : { scope: error.scope }),
      });
    });
    attach("volume-level", (level) => {
      this.options.onEvent({ type: "volume-level", level });
    });

    await call.start({
      userData: {
        disha_session_id: this.options.sessionId,
        agent_language: this.options.language,
      },
    });
  }

  async stop(): Promise<void> {
    if (!this.call) {
      return;
    }
    await this.call.stop();
  }

  async dispose(): Promise<void> {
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
