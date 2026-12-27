import { WebSocket } from "ws";
import {
  DEFAULT_SARVAM_TTS_MODEL,
  DEFAULT_SARVAM_TTS_VOICE,
  SARVAM_TTS_WS_PATH,
  resolveSarvamConfig,
  toSarvamLanguageCode,
  type SarvamConfig,
} from "./sarvam";

export type VoiceTtsServerEvent =
  | { type: "ready" }
  | { type: "audio"; data: string; encoding?: string; sampleRate?: number }
  | { type: "done" }
  | { type: "error"; code: string; message: string }
  | { type: "closed" };

type BrowserMessage =
  | { type: "start"; language?: string; speaker?: string; model?: string }
  | { type: "text"; text: string; flush?: boolean }
  | { type: "flush" }
  | { type: "stop" };

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

export class VoiceTtsSession {
  private upstream: WebSocket | null = null;
  private closed = false;
  private readonly config: SarvamConfig;
  private readonly onEvent: (event: VoiceTtsServerEvent) => void;
  private languageCode = "en-IN";
  private speaker = DEFAULT_SARVAM_TTS_VOICE;
  private model = DEFAULT_SARVAM_TTS_MODEL;

  constructor(onEvent: (event: VoiceTtsServerEvent) => void, env: NodeJS.ProcessEnv = process.env) {
    const config = resolveSarvamConfig(env);
    if (!config) throw new Error("missing-sarvam-config");
    this.config = config;
    this.onEvent = onEvent;
  }

  async start(language?: string, speaker?: string, model?: string): Promise<void> {
    this.languageCode = toSarvamLanguageCode(language ?? "en");
    this.speaker = speaker?.trim() || this.config.ttsVoice || DEFAULT_SARVAM_TTS_VOICE;
    this.model = model?.trim() || this.config.ttsModel || DEFAULT_SARVAM_TTS_MODEL;
    const wsBase = this.config.baseUrl.replace(/^http/i, "ws");
    const url = new URL(`${wsBase}${SARVAM_TTS_WS_PATH}`);
    url.searchParams.set("model", this.model);
    url.searchParams.set("send_completion_event", "true");

    const ws = new WebSocket(url.toString(), {
      headers: { "api-subscription-key": this.config.apiKey },
    });
    this.upstream = ws;

    ws.on("open", () => {
      if (this.closed) return;
      const configMsg = {
        type: "config",
        config: {
          speaker: this.speaker,
          target_language_code: this.languageCode,
          model: this.model,
          output_audio_codec: "mp3",
          output_audio_bitrate: "128k",
        },
        speaker: this.speaker,
        target_language_code: this.languageCode,
        model: this.model,
      };
      ws.send(JSON.stringify(configMsg));
      this.onEvent({ type: "ready" });
    });

    ws.on("message", (raw) => {
      if (this.closed) return;
      let parsed: unknown;
      try { parsed = JSON.parse(raw.toString()); } catch { return; }
      const obj = asObject(parsed);
      if (!obj) return;
      const type = String(obj.type ?? "").toLowerCase();
      // Sarvam may send {type:"audio", data:{audio:"..."}} or {audio:"..."}
      const audio = typeof obj.audio === "string"
        ? obj.audio
        : typeof asObject(obj.data)?.audio === "string"
          ? String((asObject(obj.data) as any).audio)
          : undefined;
      if (audio) {
        this.onEvent({ type: "audio", data: audio, encoding: "mp3" });
        if (type.includes("final") || type.includes("done") || type.includes("complete")) {
          this.onEvent({ type: "done" });
        }
        return;
      }
      if (type.includes("complete") || type.includes("done") || type.includes("final")) {
        this.onEvent({ type: "done" });
        return;
      }
      if (type.includes("error")) {
        const msg = typeof obj.message === "string" ? obj.message : "Sarvam TTS realtime error";
        const code = typeof obj.code === "string" ? obj.code : "upstream";
        this.onEvent({ type: "error", code, message: msg });
      }
    });

    ws.on("close", () => { if (!this.closed) this.onEvent({ type: "closed" }); });
    ws.on("error", (err) => {
      if (this.closed) return;
      console.warn("[disha-voice-tts] upstream error", (err as any)?.message ?? err);
      this.onEvent({ type: "error", code: "upstream", message: "Sarvam realtime TTS connection failed." });
    });
  }

  sendText(text: string, flush = true): void {
    const ws = this.upstream;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const msg = { type: "text", text, flush };
    ws.send(JSON.stringify(msg));
  }

  flush(): void {
    const ws = this.upstream;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "flush" }));
  }

  stop(): void {
    this.closed = true;
    try {
      const ws = this.upstream;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: "stop" })); } catch {}
        ws.close();
      }
    } catch {}
    this.upstream = null;
  }
}

export function parseBrowserTtsMessage(raw: string): BrowserMessage | null {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const type = String(obj.type ?? "");
    if (type === "start") return { type: "start", language: typeof obj.language === "string" ? obj.language : undefined, speaker: typeof obj.speaker === "string" ? obj.speaker : undefined, model: typeof obj.model === "string" ? obj.model : undefined };
    if (type === "text") return { type: "text", text: typeof obj.text === "string" ? obj.text : "", flush: obj.flush === true };
    if (type === "flush") return { type: "flush" };
    if (type === "stop") return { type: "stop" };
    return null;
  } catch {
    return null;
  }
}
