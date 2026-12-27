export type RealtimeSttEvent =
  | { type: "ready" }
  | { type: "partial"; transcript: string }
  | { type: "final"; transcript: string }
  | { type: "error"; message: string }
  | { type: "closed" };

type Handlers = {
  onEvent: (event: RealtimeSttEvent) => void;
};

function toBase64Pcm16(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i] ?? 0));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000) return input;
  const ratio = inputRate / 16000;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio) + 1);
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j] ?? 0;
      count += 1;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

export class RealtimeSttClient {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private readonly handlers: Handlers;
  private closed = false;
  private lastPartial = "";

  constructor(handlers: Handlers) {
    this.handlers = handlers;
  }

  async start(origin: string, language: string): Promise<void> {
    const wsOrigin = origin.replace(/^http/i, "ws");
    const url = `${wsOrigin}/ws/voice-stt?language=${encodeURIComponent(language)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as any;
        if (msg?.type === "ready") this.handlers.onEvent({ type: "ready" });
        else if (msg?.type === "partial") {
          this.lastPartial = String(msg.transcript ?? "");
          this.handlers.onEvent({ type: "partial", transcript: this.lastPartial });
        } else if (msg?.type === "final") {
          const transcript = String(msg.transcript ?? "");
          if (transcript) this.handlers.onEvent({ type: "final", transcript });
        } else if (msg?.type === "error") {
          this.handlers.onEvent({ type: "error", message: String(msg.message ?? "Realtime STT error") });
        } else if (msg?.type === "closed") {
          this.handlers.onEvent({ type: "closed" });
        }
      } catch {
        // ignore
      }
    };
    ws.onerror = () => this.handlers.onEvent({ type: "error", message: "Realtime STT connection failed." });
    ws.onclose = () => {
      if (!this.closed) this.handlers.onEvent({ type: "closed" });
    };

    await new Promise<void>((resolve, reject) => {
      const t = window.setTimeout(() => reject(new Error("ws-open-timeout")), 4000);
      ws.onopen = () => { window.clearTimeout(t); resolve(); };
      ws.onerror = () => { window.clearTimeout(t); reject(new Error("ws-open-failed")); };
    });

    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const audioCtx = new AudioCtx();
    this.audioCtx = audioCtx;
    const source = audioCtx.createMediaStreamSource(this.stream);
    this.source = source;
    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    this.processor = processor;
    processor.onaudioprocess = (e) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const pcm16k = downsampleTo16k(input, audioCtx.sampleRate);
      // send roughly 100ms+ chunks; 4096 at 48k is ~85ms which is fine.
      const data = toBase64Pcm16(pcm16k);
      this.ws.send(JSON.stringify({ type: "audio", data, sampleRate: 16000, encoding: "pcm_s16le" }));
    };
    source.connect(processor);
    processor.connect(audioCtx.destination);
  }

  async stop(): Promise<string> {
    const ws = this.ws;
    return await new Promise<string>((resolve) => {
      let settled = false;
      const finish = (value: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(this.lastPartial), 1500);
      if (ws && ws.readyState === WebSocket.OPEN) {
        const oldOnMessage = ws.onmessage;
        ws.onmessage = (ev) => {
          oldOnMessage?.call(ws, ev);
          try {
            const msg = JSON.parse(String(ev.data)) as any;
            if (msg?.type === "final" && typeof msg.transcript === "string" && msg.transcript.trim()) {
              finish(msg.transcript.trim());
            }
          } catch {}
        };
        ws.send(JSON.stringify({ type: "stop" }));
      } else {
        finish(this.lastPartial);
      }
    }).finally(() => {
      this.cleanup();
    });
  }

  cleanup(): void {
    this.closed = true;
    try { this.processor?.disconnect(); } catch {}
    try { this.source?.disconnect(); } catch {}
    try { this.audioCtx?.close(); } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    try { this.ws?.close(); } catch {}
    this.processor = null;
    this.source = null;
    this.audioCtx = null;
    this.stream = null;
    this.ws = null;
  }
}
