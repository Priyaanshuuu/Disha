import { z } from "zod";
import {
  DEFAULT_SARVAM_STT_KEYTERMS,
  DEFAULT_SARVAM_STT_MODEL,
  SARVAM_STT_REST_PATH,
  SarvamError,
  fromSarvamLanguageCode,
  requireSarvamConfig,
  sarvamMultipart,
  toSarvamLanguageCode,
} from "../../../../lib/sarvam";

const NO_STORE = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
} as const;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10MB guardrail

const SttResponseSchema = z
  .object({
    transcript: z.string().optional(),
    language_code: z.string().optional(),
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
  const reqId = `stt-${Date.now()}`;
  let config;
  try {
    config = requireSarvamConfig();
  } catch (error) {
    const e = error as SarvamError;
    console.warn("[disha-stt]", { reqId, event: "missing_config", code: e.code ?? "missing-key" });
    return errorJson(503, e.code ?? "missing-key", "Sarvam is not configured on the server.");
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    console.warn("[disha-stt]", { reqId, event: "bad_form_data" });
    return errorJson(400, "invalid-request", "Expected multipart/form-data audio upload.");
  }

  const file = form.get("file") ?? form.get("audio");
  if (!(file instanceof File)) {
    console.warn("[disha-stt]", { reqId, event: "missing_audio" });
    return errorJson(400, "missing-audio", "Missing audio file field ('file').");
  }
  if (file.size <= 0) {
    return errorJson(400, "empty-audio", "Audio file is empty.");
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return errorJson(413, "audio-too-large", "Audio file is too large.");
  }

  const languageInput =
    (typeof form.get("language_code") === "string" && (form.get("language_code") as string)) ||
    (typeof form.get("language") === "string" && (form.get("language") as string)) ||
    undefined;
  const model =
    (typeof form.get("model") === "string" && (form.get("model") as string).trim()) ||
    config.sttModel ||
    DEFAULT_SARVAM_STT_MODEL;

  console.info("[disha-stt]", { reqId, event: "request", fileName: file.name, fileType: file.type, fileSize: file.size, languageInput: languageInput ?? null, model });

  const out = new FormData();
  out.append("file", file, file.name || "audio.webm");
  out.append("model", model);
  if (languageInput) {
    out.append("language_code", toSarvamLanguageCode(languageInput));
  }
  // keyterms help with govt portal vocab; Sarvam REST accepts a JSON string.
  out.append("with_timestamps", "false");
  out.append("keyterms", JSON.stringify(DEFAULT_SARVAM_STT_KEYTERMS));

  try {
    const { data, requestId } = await sarvamMultipart<unknown>(config, {
      path: SARVAM_STT_REST_PATH,
      form: out,
      requestId: reqId,
    });
    const parsed = SttResponseSchema.safeParse(data);
    if (!parsed.success) {
      console.warn("[disha-stt]", { reqId, event: "invalid_response" });
      return errorJson(502, "invalid-response", "Sarvam STT returned an unexpected response.");
    }
    const transcript = (parsed.data.transcript ?? "").trim();
    const languageCode = parsed.data.language_code ?? (languageInput ? toSarvamLanguageCode(languageInput) : "en-IN");
    console.info("[disha-stt]", { reqId, event: "transcript", transcriptLength: transcript.length, languageCode, requestId: parsed.data.request_id ?? requestId, transcriptPreview: transcript.slice(0, 120) });
    return Response.json(
      {
        transcript,
        language_code: languageCode,
        language: fromSarvamLanguageCode(languageCode),
        request_id: parsed.data.request_id ?? requestId,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch (error) {
    const e = error as SarvamError;
    const status =
      e.code === "credits-exhausted" ? 402 :
      e.code === "rate-limited" ? 429 :
      e.code === "timeout" ? 504 :
      e.code === "missing-key" ? 503 :
      e.status && e.status >= 400 && e.status < 500 ? 502 : 502;
    console.warn("[disha-stt]", { reqId, event: "error", code: e.code ?? "upstream", status: e.status ?? null, message: e.message });
    return errorJson(status, e.code ?? "upstream", `STT request failed: ${e.code ?? "upstream"}${e.status ? ` (${e.status})` : ""}`);
  }
}
