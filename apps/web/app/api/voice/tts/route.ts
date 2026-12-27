import { z } from "zod";
import {
  DEFAULT_SARVAM_TTS_MODEL,
  DEFAULT_SARVAM_TTS_VOICE,
  SARVAM_TTS_REST_PATH,
  SarvamError,
  requireSarvamConfig,
  sarvamJson,
  toSarvamLanguageCode,
} from "../../../../lib/sarvam";

const NO_STORE = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
} as const;
const MAX_TTS_CHARS = 2500;

const TtsRequestSchema = z.object({
  text: z.string().trim().min(1).max(MAX_TTS_CHARS),
  language: z.string().optional(),
  target_language_code: z.string().optional(),
  speaker: z.string().optional(),
  voice: z.string().optional(),
  model: z.string().optional(),
});

const TtsResponseSchema = z
  .object({
    audios: z.array(z.string().min(1)).min(1).optional(),
    request_id: z.string().optional(),
  })
  .passthrough();

function errorJson(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers: NO_STORE });
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  let config;
  try {
    config = requireSarvamConfig();
  } catch (error) {
    const e = error as SarvamError;
    return errorJson(503, e.code ?? "missing-key", "Sarvam is not configured on the server.");
  }

  const raw = await request.json().catch(() => null);
  const parsed = TtsRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return errorJson(400, "invalid-request", "Invalid TTS request.");
  }

  const body = parsed.data;
  const languageCode = toSarvamLanguageCode(body.target_language_code ?? body.language ?? "en-IN");
  const speaker = body.speaker ?? body.voice ?? config.ttsVoice ?? DEFAULT_SARVAM_TTS_VOICE;
  const model = body.model ?? config.ttsModel ?? DEFAULT_SARVAM_TTS_MODEL;

  try {
    const { data, requestId } = await sarvamJson<unknown>(config, {
      path: SARVAM_TTS_REST_PATH,
      body: {
        text: body.text,
        target_language_code: languageCode,
        speaker,
        model,
      },
      requestId: `tts-${Date.now()}`,
    });

    const tts = TtsResponseSchema.safeParse(data);
    const audioBase64 = tts.success ? tts.data.audios?.[0] : undefined;
    if (!audioBase64) {
      return errorJson(502, "invalid-response", "Sarvam TTS returned no audio.");
    }

    const bytes = Uint8Array.from(Buffer.from(audioBase64, "base64"));
    return new Response(bytes, {
      status: 200,
      headers: {
        ...NO_STORE,
        "Content-Type": "audio/wav",
        "X-Disha-Tts-Request-Id": tts.data?.request_id ?? requestId,
        "X-Disha-Tts-Language": languageCode,
      },
    });
  } catch (error) {
    const e = error as SarvamError;
    const status =
      e.code === "credits-exhausted" ? 402 :
      e.code === "rate-limited" ? 429 :
      e.code === "timeout" ? 504 :
      e.code === "missing-key" ? 503 : 502;
    return errorJson(status, e.code ?? "upstream", "TTS request failed.");
  }
}
