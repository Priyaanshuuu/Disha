import { WebSocket } from "ws";
import {
  DEFAULT_SARVAM_STT_MODEL,
  SARVAM_STT_WS_PATH,
  resolveSarvamConfig,
  toSarvamLanguageCode,
  type SarvamConfig,
} from "./sarvam";

export type VoiceSttServerEvent =
  | { type: "ready"; model: string; languageCode: string }
  | { type: "partial"; transcript: string; languageCode?: string }
  | { type: "final"; transcript: string; languageCode?: string }
  | { type: "error"; code: string; message: string }
  | { type: "closed" };

type BrowserMessage =
  | { type: "start"; language?: string; model?: string }
  | { type: "audio"; data: string; sampleRate?: number; encoding?: string }
  | { type: "stop" };

const DEFAULT_SAMPLE_RATE = 16000;

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function pickTranscript(obj: Record<string, unknown>): string {
  const direct = typeof obj.transcript === "string" ? obj.transcript : undefined;
  if (direct?.trim()) return direct;
  const data = asObject(obj.data);
  if (data && typeof data.transcript === "string") return data.transcript;
  const text = typeof obj.text === "string" ? obj.text : undefined;
  return text ?? "";
}

function pickLanguage(obj: Record<string, unknown>): string | undefined {
  const v = obj.language_code ?? obj.languageCode ?? asObject(obj.data)?.language_code;
  return typeof v === "string" ? v : undefined;
}

export class VoiceSttSession {
  private upstream: WebSocket | null = null;
  private closed = false;
  private readonly config: SarvamConfig;
  private readonly onEvent: (event: VoiceSttServerEvent) => void;
  private languageCode = "en-IN";
  private model = DEFAULT_SARVAM_STT_MODEL;

  constructor(onEvent: (event: VoiceSttServerEvent) => void, env: NodeJS.ProcessEnv = process.env) {
    const config = resolveSarvamConfig(env);
    if (!config) throw new Error("missing-sarvam-config");
    this.config = config;
    this.onEvent = onEvent;
  }

  async start(language?: string, model?: string): Promise<void> {
    this.languageCode = toSarvamLanguageCode(language ?? "en");
    this.model = model?.trim() || this.config.sttModel || DEFAULT_SARVAM_STT_MODEL;
    const wsBase = this.config.baseUrl.replace(/^http/i, "ws");
    const url = new URL(`${wsBase}${SARVAM_STT_WS_PATH}`);
    url.searchParams.set("model", this.model);
    // Sarvam realtime expects language_code; auto/unknown is handled by caller.
    url.searchParams.set("language-code", this.languageCode);
    url.searchParams.set("sample_rate", String(DEFAULT_SAMPLE_RATE));
    url.searchParams.set("input_audio_codec", "pcm_s16le");

    const ws = new WebSocket(url.toString(), {
      headers: { "api-subscription-key": this.config.apiKey },
    });
    this.upstream = ws;

    ws.on("open", () => {
      if (this.closed) return;
      // Some Sarvam realtime deployments expect an initial config message.
      const configMsg = {
        type: "config",
        config: {
          model: this.model,
          language_code: this.languageCode,
          sample_rate: DEFAULT_SAMPLE_RATE,
          input_audio_codec: "pcm_s16le",
          encoding: "pcm_s16le",
        },
      };
      ws.send(JSON.stringify(configMsg));
      this.onEvent({ type: "ready", model: this.model, languageCode: this.languageCode });
    });

    ws.on("message", (raw) => {
      if (this.closed) return;
      const text = raw.toString();
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { return; }
      const obj = asObject(parsed);
      if (!obj) return;
      const type = String(obj.type ?? "");
      const transcript = pickTranscript(obj).trim();
      const languageCode = pickLanguage(obj) ?? this.languageCode;

      if (type.includes("partial")) {
        if (transcript) this.onEvent({ type: "partial", transcript, languageCode });
        return;
      }
      if (type.includes("final") || type === "transcript") {
        if (transcript) this.onEvent({ type: "final", transcript, languageCode });
        return;
      }
      if (type.includes("error")) {
        const msg = typeof obj.message === "string" ? obj.message : "Sarvam STT realtime error";
        const code = typeof obj.code === "string" ? obj.code : "upstream";
        this.onEvent({ type: "error", code, message: msg });
        return;
      }
      // Unknown but potentially useful transcript-bearing payload.
      if (transcript) {
        this.onEvent({ type: "partial", transcript, languageCode });
      }
    });

    ws.on("close", (code, reason) => {
      if (this.closed) return;
      console.warn("[disha-voice-stt] upstream closed", { code, reason: reason.toString() });
      this.onEvent({ type: "closed" });
    });

    ws.on("error", (err) => {
      if (this.closed) return;
      console.warn("[disha-voice-stt] upstream error", err?.message ?? err);
      this.onEvent({ type: "error", code: "upstream", message: "Sarvam realtime STT connection failed." });
    });
  }

  sendAudio(base64Pcm16: string, sampleRate = DEFAULT_SAMPLE_RATE): void {
    const ws = this.upstream;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    // Send common shapes; Sarvam will ignore unknown fields.
    const msg = {
      type: "audio",
      audio: {
        data: base64Pcm16,
        encoding: "pcm_s16le",
        sample_rate: sampleRate,
        input_audio_codec: "pcm_s16le",
      },
      data: {
        audio: base64Pcm16,
        sample_rate: sampleRate,
        encoding: "pcm_s16le",
      },
    };
    ws.send(JSON.stringify(msg));
  }

  stop(): void {
    const ws = this.upstream;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ type: "stop" })); } catch {}
      try { ws.send(JSON.stringify({ type: "flush" })); } catch {}
      ws.close();
    }
  }

  close(): void {
    this.closed = true;
    try { this.upstream?.close(); } catch {}
    this.upstream = null;
  }
}

export function parseBrowserVoiceMessage(raw: string): BrowserMessage | null {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const type = String(obj.type ?? "");
    if (type === "start") return { type: "start", language: typeof obj.language === "string" ? obj.language : undefined, model: typeof obj.model === "string" ? obj.model : undefined };
    if (type === "audio") return { type: "audio", data: typeof obj.data === "string" ? obj.data : "", sampleRate: typeof obj.sampleRate === "number" ? obj.sampleRate : undefined, encoding: typeof obj.encoding === "string" ? obj.encoding : undefined };
    if (type === "stop") return { type: "stop" };
    return null;
  } catch {
    return null;
  }
}
