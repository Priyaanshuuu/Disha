export type RealtimeTtsEvent =
  | { type: "ready" }
  | { type: "playing" }
  | { type: "done" }
  | { type: "error"; message: string };

type Handlers = { onEvent?: (event: RealtimeTtsEvent) => void };

export class RealtimeTtsClient {
  private ws: WebSocket | null = null;
  private audio: HTMLAudioElement | null = null;
  private mediaSource: MediaSource | null = null;
  private sourceBuffer: SourceBuffer | null = null;
  private queue: Uint8Array[] = [];
  private appending = false;
  private closed = false;
  private doneReceived = false;
  private objectUrl: string | null = null;
  private readonly handlers: Handlers;

  constructor(handlers: Handlers = {}) {
    this.handlers = handlers;
  }

  async speak(origin: string, language: string, text: string): Promise<void> {
    this.stop();
    this.closed = false;
    this.doneReceived = false;
    this.queue = [];

    const wsOrigin = origin.replace(/^http/i, "ws");
    const ws = new WebSocket(`${wsOrigin}/ws/voice-tts?language=${encodeURIComponent(language)}`);
    this.ws = ws;

    const audio = new Audio();
    this.audio = audio;
    audio.preload = "auto";

    const useMediaSource = "MediaSource" in window && MediaSource.isTypeSupported("audio/mpeg");
    if (useMediaSource) {
      const ms = new MediaSource();
      this.mediaSource = ms;
      const url = URL.createObjectURL(ms);
      this.objectUrl = url;
      audio.src = url;
      ms.addEventListener("sourceopen", () => {
        try {
          const sb = ms.addSourceBuffer("audio/mpeg");
          this.sourceBuffer = sb;
          sb.addEventListener("updateend", () => this.flushQueue());
        } catch (err) {
          this.handlers.onEvent?.({ type: "error", message: "Audio playback setup failed." });
        }
      }, { once: true });
    }

    const pumpBlobFallback = () => {
      if (useMediaSource) return;
      if (this.queue.length === 0) return;
      const blob = new Blob(this.queue.map((c) => c.buffer as ArrayBuffer), { type: "audio/mpeg" });
      const url = URL.createObjectURL(blob);
      if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = url;
      audio.src = url;
      void audio.play().catch(() => undefined);
    };

    ws.onmessage = async (ev) => {
      if (this.closed) return;
      let msg: any;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg?.type === "ready") {
        this.handlers.onEvent?.({ type: "ready" });
        ws.send(JSON.stringify({ type: "text", text, flush: true }));
        return;
      }
      if (msg?.type === "audio" && typeof msg.data === "string") {
        const bin = atob(msg.data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        this.queue.push(bytes);
        if (useMediaSource) {
          this.flushQueue();
          if (audio.paused) {
            void audio.play().then(() => this.handlers.onEvent?.({ type: "playing" })).catch(() => undefined);
          }
        } else {
          // fallback: wait for done
        }
        return;
      }
      if (msg?.type === "done") {
        this.doneReceived = true;
        if (!useMediaSource) {
          pumpBlobFallback();
        } else {
          this.flushQueue();
          window.setTimeout(() => this.endMediaSource(), 200);
        }
        return;
      }
      if (msg?.type === "error") {
        this.handlers.onEvent?.({ type: "error", message: String(msg.message ?? "TTS error") });
      }
    };

    ws.onerror = () => this.handlers.onEvent?.({ type: "error", message: "Realtime TTS connection failed." });
    ws.onclose = () => {
      if (!this.closed && !this.doneReceived) this.handlers.onEvent?.({ type: "error", message: "Realtime TTS closed." });
    };

    audio.onended = () => {
      if (!this.closed) this.handlers.onEvent?.({ type: "done" });
    };

    await new Promise<void>((resolve, reject) => {
      const t = window.setTimeout(() => reject(new Error("tts-ws-timeout")), 5000);
      ws.onopen = () => { window.clearTimeout(t); resolve(); };
      ws.onerror = () => { window.clearTimeout(t); reject(new Error("tts-ws-failed")); };
    });
  }

  private flushQueue(): void {
    const sb = this.sourceBuffer;
    const ms = this.mediaSource;
    if (!sb || !ms || this.appending || sb.updating || this.queue.length === 0) return;
    const next = this.queue.shift();
    if (!next) return;
    this.appending = true;
    try {
      sb.appendBuffer(next.buffer as ArrayBuffer);
      this.appending = false;
    } catch {
      this.appending = false;
      // if buffer full/invalid, drop remaining
      this.queue = [];
    }
  }

  private endMediaSource(): void {
    const ms = this.mediaSource;
    const sb = this.sourceBuffer;
    if (!ms || ms.readyState !== "open") return;
    if (sb?.updating) {
      window.setTimeout(() => this.endMediaSource(), 100);
      return;
    }
    try { ms.endOfStream(); } catch {}
  }

  stop(): void {
    this.closed = true;
    try { this.ws?.send(JSON.stringify({ type: "stop" })); } catch {}
    try { this.ws?.close(); } catch {}
    this.ws = null;
    if (this.audio) {
      try { this.audio.pause(); this.audio.src = ""; } catch {}
    }
    this.audio = null;
    try {
      if (this.mediaSource && this.mediaSource.readyState === "open") this.mediaSource.endOfStream();
    } catch {}
    this.mediaSource = null;
    this.sourceBuffer = null;
    this.queue = [];
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }
}
