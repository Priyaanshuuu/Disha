import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as sttPost } from "../app/api/voice/stt/route";
import { POST as ttsPost } from "../app/api/voice/tts/route";
import { SARVAM_API_KEY_ENV, SARVAM_CHAT_MODEL_ENV } from "../lib/sarvam";

const originalFetch = globalThis.fetch;
const originalKey = process.env[SARVAM_API_KEY_ENV];
const originalChatModel = process.env[SARVAM_CHAT_MODEL_ENV];

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe("voice routes", () => {
  beforeEach(() => {
    process.env[SARVAM_API_KEY_ENV] = "test-sarvam-key";
    delete process.env[SARVAM_CHAT_MODEL_ENV];
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    restoreEnv(SARVAM_API_KEY_ENV, originalKey);
    restoreEnv(SARVAM_CHAT_MODEL_ENV, originalChatModel);
    vi.restoreAllMocks();
  });

  it("STT returns 503 when Sarvam key is missing", async () => {
    delete process.env[SARVAM_API_KEY_ENV];
    const req = new Request("http://localhost/api/voice/stt", { method: "POST", body: new FormData() });
    const res = await sttPost(req);
    expect(res.status).toBe(503);
    const body = await res.json() as any;
    expect(body.error.code).toBe("missing-key");
  });

  it("STT rejects missing audio file", async () => {
    const req = new Request("http://localhost/api/voice/stt", { method: "POST", body: new FormData() });
    const res = await sttPost(req);
    expect(res.status).toBe(400);
  });

  it("STT forwards multipart to Sarvam and returns transcript", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("api-subscription-key")).toBe("test-sarvam-key");
      expect(init?.body).toBeInstanceOf(FormData);
      const fd = init?.body as FormData;
      expect(fd.get("model")).toBe("saaras:v4");
      expect(fd.get("language_code")).toBe("hi-IN");
      expect(fd.getAll("keyterms").length).toBeGreaterThan(0);
      return new Response(JSON.stringify({ transcript: "नमस्ते", language_code: "hi-IN", request_id: "stt-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([1, 2, 3])], "sample.webm", { type: "audio/webm" }));
    fd.append("language", "hi");
    const res = await sttPost(new Request("http://localhost/api/voice/stt", { method: "POST", body: fd }));
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.transcript).toBe("नमस्ते");
    expect(body.language_code).toBe("hi-IN");
    expect(body.language).toBe("hi");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
  });

  it("TTS returns 503 when Sarvam key is missing", async () => {
    delete process.env[SARVAM_API_KEY_ENV];
    const res = await ttsPost(new Request("http://localhost/api/voice/tts", { method: "POST", body: JSON.stringify({ text: "hi" }) }));
    expect(res.status).toBe(503);
  });

  it("TTS rejects invalid request body", async () => {
    const res = await ttsPost(new Request("http://localhost/api/voice/tts", { method: "POST", body: JSON.stringify({}) }));
    expect(res.status).toBe(400);
  });

  it("TTS calls Sarvam and returns audio bytes", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("api-subscription-key")).toBe("test-sarvam-key");
      const sent = JSON.parse(String(init?.body));
      expect(sent.text).toBe("नमस्ते");
      expect(sent.target_language_code).toBe("hi-IN");
      expect(sent.model).toBe("bulbul:v4-flash");
      expect(sent.speaker).toBe("kavya_hi_conversational");
      return new Response(JSON.stringify({ audios: [Buffer.from("wav-data").toString("base64")], request_id: "tts-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await ttsPost(new Request("http://localhost/api/voice/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "नमस्ते", language: "hi" }),
    }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("audio/wav");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Buffer.from(bytes).toString("utf8")).toBe("wav-data");
  });

  it("TTS maps 402 credits exhausted", async () => {
    globalThis.fetch = vi.fn(async () => new Response("no credits", { status: 402 })) as unknown as typeof fetch;
    const res = await ttsPost(new Request("http://localhost/api/voice/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "hello", language: "en" }),
    }));
    expect(res.status).toBe(402);
    const body = await res.json() as any;
    expect(body.error.code).toBe("credits-exhausted");
  });
});
