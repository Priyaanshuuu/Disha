import type {
  BolnaWebCallEvents,
  BolnaWebCallOptions,
  CallState,
} from "@bolna/web-call";
import { describe, expect, it, vi } from "vitest";
import {
  PanelVoiceClient,
  type BolnaCallLike,
  type CreateBolnaCall,
  type VoiceClientEvent,
} from "./bolna-call";
import type { SpeechMonitorHandlers } from "./ducking";

type AnyListener = (...args: unknown[]) => void;

class FakeCall implements BolnaCallLike {
  private readonly listeners = new Map<
    keyof BolnaWebCallEvents,
    Set<AnyListener>
  >();
  readonly subscribed: Array<keyof BolnaWebCallEvents> = [];
  startOptions?: { userData?: Record<string, unknown> };
  stopped = false;

  constructor(
    private state: CallState = "idle",
    private readonly runId: string | null = "run-1",
  ) {}

  on<K extends keyof BolnaWebCallEvents>(
    event: K,
    listener: BolnaWebCallEvents[K],
  ): this {
    this.subscribed.push(event);
    const listeners = this.listeners.get(event) ?? new Set<AnyListener>();
    listeners.add(listener as unknown as AnyListener);
    this.listeners.set(event, listeners);
    return this;
  }

  off<K extends keyof BolnaWebCallEvents>(
    event: K,
    listener: BolnaWebCallEvents[K],
  ): this {
    this.listeners.get(event)?.delete(listener as unknown as AnyListener);
    return this;
  }

  emit<K extends keyof BolnaWebCallEvents>(
    event: K,
    ...args: Parameters<BolnaWebCallEvents[K]>
  ): void {
    if (event === "state-change") {
      this.state = args[0] as CallState;
    }
    for (const listener of this.listeners.get(event) ?? []) {
      listener(...(args as unknown[]));
    }
  }

  async start(options?: { userData?: Record<string, unknown> }): Promise<void> {
    this.startOptions = options;
    this.state = "connecting";
    this.emit("state-change", "connecting");
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.state = "ended";
    this.emit("state-change", "ended");
  }

  getState(): CallState {
    return this.state;
  }

  getRunId(): string | null {
    return this.runId;
  }
}

function setup(
  language: "hi" | "en" | "bn" = "hi",
  pageContext: { pageUrl?: string; pageTitle?: string } = {},
) {
  const fake = new FakeCall();
  const audio = { volume: 1 };
  let createdOptions: BolnaWebCallOptions | undefined;
  let handlers: SpeechMonitorHandlers | null = null;
  const monitor = {
    start: vi.fn(async () => undefined),
    stop: vi.fn(),
  };
  const events: VoiceClientEvent[] = [];
  const createCall: CreateBolnaCall = (options) => {
    createdOptions = options;
    return fake;
  };
  const client = new PanelVoiceClient({
    sessionUrl: "http://localhost:3000/api/bolna-session",
    sessionId: "disha-test",
    language,
    createCall,
    onEvent: (event) => events.push(event),
    audioElement: audio,
    ...pageContext,
    createSpeechMonitor: (nextHandlers) => {
      handlers = nextHandlers;
      return monitor;
    },
  });
  return {
    fake,
    client,
    events,
    audio,
    monitor,
    speech: () => handlers,
    options: () => createdOptions,
  };
}

describe("PanelVoiceClient", () => {
  it("creates the SDK instance only when start is called", async () => {
    const { client, options } = setup();

    expect(options()).toBeUndefined();
    expect(client.state).toBe("idle");

    await client.start();

    expect(options()).toMatchObject({
      sessionUrl: "http://localhost:3000/api/bolna-session",
    });
  });

  it("subscribes to all six documented SDK events before starting", async () => {
    const { client, fake } = setup();

    await client.start();

    expect(fake.subscribed).toEqual([
      "state-change",
      "media-permission",
      "call-start",
      "call-end",
      "error",
      "volume-level",
    ]);
  });

  it("passes the Disha session id and language into userData", async () => {
    const { client, fake } = setup("en");

    await client.start();

    expect(fake.startOptions).toEqual({
      userData: { disha_session_id: "disha-test", agent_language: "en" },
    });
  });

  it("passes the active page context into userData for call-time grounding", async () => {
    const { client, fake } = setup("bn", {
      pageUrl: "https://uidai.gov.in/",
      pageTitle: "UIDAI",
    });

    await client.start();

    expect(fake.startOptions).toEqual({
      userData: {
        disha_session_id: "disha-test",
        agent_language: "bn",
        page_url: "https://uidai.gov.in/",
        page_title: "UIDAI",
      },
    });
  });

  it("forwards every SDK event to the UI callback", async () => {
    const { client, fake, events } = setup();

    await client.start();
    fake.emit("state-change", "ringing");
    fake.emit("media-permission");
    fake.emit("call-start");
    fake.emit("volume-level", 0.42);
    fake.emit("call-end", { reason: "remote-hangup" });
    fake.emit("error", { code: "at_capacity", message: "busy", scope: "global" });

    expect(events).toEqual([
      { type: "state-change", state: "connecting" },
      { type: "state-change", state: "ringing" },
      { type: "media-permission" },
      { type: "call-start" },
      { type: "volume-level", level: 0.42 },
      { type: "call-end", reason: "remote-hangup" },
      {
        type: "error",
        code: "at_capacity",
        message: "busy",
        scope: "global",
      },
    ]);
  });

  it("exposes run and state information for the panel", async () => {
    const { client, fake } = setup();

    await client.start();
    fake.emit("state-change", "active");

    expect(client.state).toBe("active");
    expect(client.runId).toBe("run-1");
  });

  it("stops the call and detaches listeners on dispose", async () => {
    const { client, fake, events } = setup();

    await client.start();
    await client.dispose();
    fake.emit("volume-level", 1);

    expect(fake.stopped).toBe(true);
    expect(events).not.toContainEqual({ type: "volume-level", level: 1 });
  });

  it("starts the speech monitor and passes a duckable audio element", async () => {
    const { client, options, audio, monitor, speech } = setup();

    await client.start();

    expect(options()).toMatchObject({ audioElement: audio });
    expect(monitor.start).toHaveBeenCalledTimes(1);
    expect(speech()).not.toBeNull();
  });

  it("ducks agent audio and emits barge-in only when the agent is speaking", async () => {
    const { client, fake, events, audio, speech } = setup();

    await client.start();
    fake.emit("volume-level", 0.5);
    speech()!.onSpeech();

    expect(audio.volume).toBe(0.18);
    expect(events).toContainEqual({ type: "ducking", active: true });
    expect(events).toContainEqual({ type: "barge-in", source: "local-mic" });

    speech()!.onSilence();

    expect(audio.volume).toBe(1);
    expect(events).toContainEqual({ type: "ducking", active: false });
  });

  it("does not invalidate a turn when the caller speaks during silence", async () => {
    const { client, fake, events, audio, speech } = setup();

    await client.start();
    fake.emit("volume-level", 0);
    speech()!.onSpeech();

    expect(audio.volume).toBe(1);
    expect(events).not.toContainEqual({ type: "barge-in", source: "local-mic" });
  });

  it("cooldowns repeated barge-in events from one utterance", async () => {
    const { client, fake, events, speech } = setup();

    await client.start();
    fake.emit("volume-level", 0.5);
    speech()!.onSpeech();
    speech()!.onSilence();
    fake.emit("volume-level", 0.5);
    speech()!.onSpeech();

    expect(
      events.filter((event) => event.type === "barge-in"),
    ).toHaveLength(1);
  });

  it("restores audio and stops monitoring when the call ends", async () => {
    const { client, fake, events, audio, monitor, speech } = setup();

    await client.start();
    fake.emit("volume-level", 0.5);
    speech()!.onSpeech();
    fake.emit("call-end", { reason: "remote-hangup" });

    expect(audio.volume).toBe(1);
    expect(monitor.stop).toHaveBeenCalledTimes(1);
    expect(events).toContainEqual({ type: "ducking", active: false });
  });
});
