import { randomUUID } from "node:crypto";

export const SARVAM_API_KEY_ENV = "SARVAM_API_KEY";
export const SARVAM_BASE_URL_ENV = "SARVAM_BASE_URL";
export const SARVAM_CHAT_MODEL_ENV = "SARVAM_CHAT_MODEL";
export const SARVAM_STT_MODEL_ENV = "SARVAM_STT_MODEL";
export const SARVAM_TTS_MODEL_ENV = "SARVAM_TTS_MODEL";
export const SARVAM_TTS_VOICE_ENV = "SARVAM_TTS_VOICE";

export const DEFAULT_SARVAM_BASE_URL = "https://api.sarvam.ai";
export const DEFAULT_SARVAM_CHAT_MODEL = "sarvam-105b-conversations";
export const DEFAULT_SARVAM_STT_MODEL = "saaras:v4";
export const DEFAULT_SARVAM_TTS_MODEL = "bulbul:v4-flash";
// Verified working with bulbul:v4-flash (Step 5 smoke). Override via SARVAM_TTS_VOICE.
export const DEFAULT_SARVAM_TTS_VOICE = "kavya_hi_conversational";

export const SARVAM_CHAT_COMPLETIONS_PATH = "/v1/chat/completions";
export const SARVAM_STT_REST_PATH = "/speech-to-text";
export const SARVAM_STT_WS_PATH = "/speech-to-text-realtime/ws";
export const SARVAM_TTS_REST_PATH = "/text-to-speech";
export const SARVAM_TTS_WS_PATH = "/text-to-speech/ws";

export const SARVAM_TIMEOUT_MS = 8_000;

export const DEFAULT_SARVAM_STT_KEYTERMS = [
  "Aadhaar",
  "UIDAI",
  "PAN",
  "OTP",
  "eKYC",
  "DigiLocker",
  "passport",
  "IRCTC",
  "EPFO",
  "UAN",
  "status",
  "download",
  "login",
  "certificate",
  "update",
  "mobile",
  "address",
] as const;

export type DishaLanguage = "hi" | "en" | "bn";

/** App language -> Sarvam BCP-47 code. Odia REST/TTS uses od-IN; realtime WS uses or-IN (handled at WS layer). */
export function toSarvamLanguageCode(language: string | undefined): string {
  const value = (language ?? "").trim().toLowerCase();
  if (value === "hi" || value === "hi-in" || value === "hindi") return "hi-IN";
  if (value === "bn" || value === "bn-in" || value === "bengali" || value === "bangla") return "bn-IN";
  if (value === "en" || value === "en-in" || value === "english") return "en-IN";
  if (value === "od" || value === "od-in" || value === "or" || value === "or-in" || value === "odia") return "od-IN";
  if (value === "ta" || value === "ta-in") return "ta-IN";
  if (value === "te" || value === "te-in") return "te-IN";
  if (value === "mr" || value === "mr-in") return "mr-IN";
  if (value === "gu" || value === "gu-in") return "gu-IN";
  if (value === "kn" || value === "kn-in") return "kn-IN";
  if (value === "ml" || value === "ml-in") return "ml-IN";
  if (value === "pa" || value === "pa-in") return "pa-IN";
  return "en-IN";
}

export function fromSarvamLanguageCode(code: string | undefined): DishaLanguage {
  const value = (code ?? "").trim().toLowerCase();
  if (value.startsWith("hi")) return "hi";
  if (value.startsWith("bn")) return "bn";
  return "en";
}

export type SarvamErrorCode =
  | "missing-key"
  | "credits-exhausted"
  | "rate-limited"
  | "upstream"
  | "timeout"
  | "invalid-response";

export class SarvamError extends Error {
  constructor(
    readonly code: SarvamErrorCode,
    readonly status?: number,
    readonly requestId?: string,
    message?: string,
  ) {
    super(message ?? `sarvam ${code}`);
    this.name = "SarvamError";
  }
}

export interface SarvamConfig {
  apiKey: string;
  baseUrl: string;
  chatModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
  timeoutMs: number;
}

export interface SarvamUsageEstimate {
  inputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
  ttsChars?: number;
}

export interface SarvamCostEstimateInr {
  sttInr: number;
  chatInr: number;
  ttsInr: number;
  totalInr: number;
}

const PAYGO_INR = {
  sttPerMinute: 0.49,
  chatInputPerMillionTokens: 10,
  chatOutputPerMillionTokens: 25,
  ttsPer1kChars: 2.0,
} as const;

function cleanEnv(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

type EnvLike = Record<string, string | undefined>;

export function resolveSarvamConfig(
  env: EnvLike = process.env,
): SarvamConfig | null {
  const apiKey = cleanEnv(env[SARVAM_API_KEY_ENV]);
  if (!apiKey) {
    return null;
  }
  return {
    apiKey,
    baseUrl: (cleanEnv(env[SARVAM_BASE_URL_ENV]) ?? DEFAULT_SARVAM_BASE_URL).replace(/\/$/, ""),
    chatModel: cleanEnv(env[SARVAM_CHAT_MODEL_ENV]) ?? DEFAULT_SARVAM_CHAT_MODEL,
    sttModel: cleanEnv(env[SARVAM_STT_MODEL_ENV]) ?? DEFAULT_SARVAM_STT_MODEL,
    ttsModel: cleanEnv(env[SARVAM_TTS_MODEL_ENV]) ?? DEFAULT_SARVAM_TTS_MODEL,
    ttsVoice: cleanEnv(env[SARVAM_TTS_VOICE_ENV]) ?? DEFAULT_SARVAM_TTS_VOICE,
    timeoutMs: SARVAM_TIMEOUT_MS,
  };
}

export function requireSarvamConfig(
  env: EnvLike = process.env,
): SarvamConfig {
  const config = resolveSarvamConfig(env);
  if (!config) {
    throw new SarvamError(
      "missing-key",
      undefined,
      undefined,
      `Missing ${SARVAM_API_KEY_ENV}. Set it in the server environment (never client).`,
    );
  }
  return config;
}

export function redactSarvamForLog(value: unknown): unknown {
  if (typeof value === "string") {
    return value
      .replace(/(api-subscription-key["']?\s*[:=]\s*["']?)([^"'\s,}]+)/gi, "$1[redacted]")
      .replace(/(Bearer\s+)[A-Za-z0-9._-]+/g, "$1[redacted]");
  }
  if (Array.isArray(value)) {
    return value.map(redactSarvamForLog);
  }
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (/api[-_]?subscription[-_]?key|authorization|api[-_]?key|secret|token/i.test(key)) {
        out[key] = "[redacted]";
      } else {
        out[key] = redactSarvamForLog(inner);
      }
    }
    return out;
  }
  return value;
}

export function estimateSarvamCostInr(usage: SarvamUsageEstimate): SarvamCostEstimateInr {
  const sttInr = ((usage.audioSeconds ?? 0) / 60) * PAYGO_INR.sttPerMinute;
  const chatInr =
    ((usage.inputTokens ?? 0) / 1_000_000) * PAYGO_INR.chatInputPerMillionTokens +
    ((usage.outputTokens ?? 0) / 1_000_000) * PAYGO_INR.chatOutputPerMillionTokens;
  const ttsInr = ((usage.ttsChars ?? 0) / 1_000) * PAYGO_INR.ttsPer1kChars;
  const totalInr = sttInr + chatInr + ttsInr;
  return { sttInr, chatInr, ttsInr, totalInr };
}

function sarvamRequestId(existing?: string): string {
  return existing?.trim() || `sarvam-${randomUUID()}`;
}

function errorCodeForStatus(status: number): SarvamErrorCode {
  if (status === 402) return "credits-exhausted";
  if (status === 429) return "rate-limited";
  if (status >= 500) return "upstream";
  return "upstream";
}

async function readErrorBody(response: Response): Promise<string | undefined> {
  try {
    const text = (await response.text()).trim();
    return text ? text.slice(0, 300) : undefined;
  } catch {
    return undefined;
  }
}

export interface SarvamJsonRequest {
  path: string;
  method?: "POST" | "GET";
  body?: unknown;
  timeoutMs?: number;
  requestId?: string;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export interface SarvamMultipartRequest {
  path: string;
  form: FormData;
  timeoutMs?: number;
  requestId?: string;
  signal?: AbortSignal;
}

export async function sarvamMultipart<T>(
  config: SarvamConfig,
  input: SarvamMultipartRequest,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ data: T; requestId: string; status: number }> {
  const requestId = sarvamRequestId(input.requestId);
  const url = `${config.baseUrl}${input.path.startsWith("/") ? input.path : `/${input.path}`}`;
  const controller = new AbortController();
  const timeoutMs = input.timeoutMs ?? config.timeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  input.signal?.addEventListener("abort", onAbort, { once: true });
  const startedAt = Date.now();
  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: {
          "api-subscription-key": config.apiKey,
          "X-Request-Id": requestId,
        },
        body: input.form,
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new SarvamError("timeout", undefined, requestId, `Sarvam request timed out after ${timeoutMs}ms`);
      }
      throw new SarvamError("upstream", undefined, requestId, "Sarvam request failed");
    }

    if (!response.ok) {
      const detail = await readErrorBody(response);
      const code = errorCodeForStatus(response.status);
      const safeDetail = detail ? `: ${redactSarvamForLog(detail) as string}` : "";
      throw new SarvamError(code, response.status, requestId, `Sarvam ${code} (${response.status})${safeDetail}`);
    }

    let data: T;
    try {
      data = (await response.json()) as T;
    } catch {
      throw new SarvamError("invalid-response", response.status, requestId, "Sarvam returned invalid JSON");
    }

    console.info(
      "[disha-sarvam]",
      JSON.stringify({ event: "sarvam.request.ok", requestId, path: input.path, status: response.status, durationMs: Date.now() - startedAt }),
    );
    return { data, requestId, status: response.status };
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", onAbort);
  }
}

export async function sarvamJson<T>(
  config: SarvamConfig,
  input: SarvamJsonRequest,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ data: T; requestId: string; status: number }> {
  const requestId = sarvamRequestId(input.requestId);
  const url = `${config.baseUrl}${input.path.startsWith("/") ? input.path : `/${input.path}`}`;
  const controller = new AbortController();
  const timeoutMs = input.timeoutMs ?? config.timeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  input.signal?.addEventListener("abort", onAbort, { once: true });

  const startedAt = Date.now();
  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: input.method ?? "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": config.apiKey,
          "X-Request-Id": requestId,
          ...(input.headers ?? {}),
        },
        body: input.body === undefined ? undefined : JSON.stringify(input.body),
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new SarvamError("timeout", undefined, requestId, `Sarvam request timed out after ${timeoutMs}ms`);
      }
      throw new SarvamError("upstream", undefined, requestId, "Sarvam request failed");
    }

    if (!response.ok) {
      const detail = await readErrorBody(response);
      const code = errorCodeForStatus(response.status);
      const safeDetail = detail ? `: ${redactSarvamForLog(detail) as string}` : "";
      throw new SarvamError(
        code,
        response.status,
        requestId,
        `Sarvam ${code} (${response.status})${safeDetail}`,
      );
    }

    let data: T;
    try {
      data = (await response.json()) as T;
    } catch {
      throw new SarvamError("invalid-response", response.status, requestId, "Sarvam returned invalid JSON");
    }

    console.info(
      "[disha-sarvam]",
      JSON.stringify({
        event: "sarvam.request.ok",
        requestId,
        path: input.path,
        status: response.status,
        durationMs: Date.now() - startedAt,
      }),
    );
    return { data, requestId, status: response.status };
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", onAbort);
  }
}

export function buildSarvamChatBody(input: {
  model?: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  temperature?: number;
  maxTokens?: number;
  responseFormat?: unknown;
  stream?: boolean;
}): Record<string, unknown> {
  return {
    model: input.model ?? DEFAULT_SARVAM_CHAT_MODEL,
    messages: input.messages,
    temperature: input.temperature ?? 0.2,
    max_tokens: input.maxTokens ?? 400,
    stream: input.stream ?? false,
    ...(input.responseFormat ? { response_format: input.responseFormat } : {}),
  };
}
