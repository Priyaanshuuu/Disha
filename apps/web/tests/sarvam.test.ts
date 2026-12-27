import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SARVAM_BASE_URL,
  DEFAULT_SARVAM_CHAT_MODEL,
  SARVAM_CHAT_COMPLETIONS_PATH,
  SarvamError,
  buildSarvamChatBody,
  estimateSarvamCostInr,
  redactSarvamForLog,
  requireSarvamConfig,
  resolveSarvamConfig,
  sarvamJson,
} from "../lib/sarvam";

describe("sarvam config", () => {
  it("returns null when API key is missing", () => {
    expect(resolveSarvamConfig({})).toBeNull();
  });

  it("resolves defaults and trims values", () => {
    const config = resolveSarvamConfig({
      SARVAM_API_KEY: "  test-key  ",
      SARVAM_BASE_URL: "https://api.sarvam.ai/",
    });
    expect(config).toMatchObject({
      apiKey: "test-key",
      baseUrl: DEFAULT_SARVAM_BASE_URL,
      chatModel: DEFAULT_SARVAM_CHAT_MODEL,
    });
  });

  it("throws a clear safe error when key is required but missing", () => {
    expect(() => requireSarvamConfig({})).toThrowError(SarvamError);
    expect(() => requireSarvamConfig({})).toThrow(/Missing SARVAM_API_KEY/);
  });
});

describe("sarvamJson", () => {
  it("sends auth header and JSON body to the expected endpoint", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const config = requireSarvamConfig({ SARVAM_API_KEY: "secret-key" });
    const result = await sarvamJson<{ ok: boolean }>(
      config,
      {
        path: SARVAM_CHAT_COMPLETIONS_PATH,
        body: { model: "sarvam-105b-conversations", messages: [] },
        requestId: "req-1",
      },
      fetchMock as unknown as typeof fetch,
    );

    expect(result.data).toEqual({ ok: true });
    expect(result.requestId).toBe("req-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/v1/chat/completions");
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");
    const headers = new Headers(init.headers);
    expect(headers.get("api-subscription-key")).toBe("secret-key");
    expect(headers.get("content-type")).toContain("application/json");
    expect(headers.get("x-request-id")).toBe("req-1");
    expect(init.body).toContain("\"sarvam-105b-conversations\"");
  });

  it("maps 402 credits exhausted", async () => {
    const fetchMock = vi.fn(async () => new Response("credits exhausted", { status: 402 }));
    const config = requireSarvamConfig({ SARVAM_API_KEY: "secret-key" });
    await expect(
      sarvamJson(config, { path: "/v1/chat/completions", body: {} }, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ name: "SarvamError", code: "credits-exhausted", status: 402 });
  });

  it("maps 429 rate limit", async () => {
    const fetchMock = vi.fn(async () => new Response("rate limit", { status: 429 }));
    const config = requireSarvamConfig({ SARVAM_API_KEY: "secret-key" });
    await expect(
      sarvamJson(config, { path: "/v1/chat/completions", body: {} }, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: "rate-limited", status: 429 });
  });

  it("maps 5xx as upstream error", async () => {
    const fetchMock = vi.fn(async () => new Response("oops", { status: 503 }));
    const config = requireSarvamConfig({ SARVAM_API_KEY: "secret-key" });
    await expect(
      sarvamJson(config, { path: "/v1/chat/completions", body: {} }, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: "upstream", status: 503 });
  });

  it("maps abort/timeout", async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal as AbortSignal | undefined;
        signal?.addEventListener("abort", () => {
          const err = new DOMException("Aborted", "AbortError");
          reject(err);
        });
      });
    });
    const config = requireSarvamConfig({ SARVAM_API_KEY: "secret-key" });
    await expect(
      sarvamJson(config, { path: "/v1/chat/completions", body: {}, timeoutMs: 5 }, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: "timeout" });
  });

  it("maps invalid JSON responses", async () => {
    const fetchMock = vi.fn(async () => new Response("not-json", { status: 200 }));
    const config = requireSarvamConfig({ SARVAM_API_KEY: "secret-key" });
    await expect(
      sarvamJson(config, { path: "/v1/chat/completions", body: {} }, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: "invalid-response" });
  });
});

describe("sarvam helpers", () => {
  it("redacts secrets from logs", () => {
    const redacted = redactSarvamForLog({
      "api-subscription-key": "real-secret",
      authorization: "Bearer abc",
      nested: { token: "x" },
      ok: "visible",
    }) as Record<string, unknown>;
    expect(redacted["api-subscription-key"]).toBe("[redacted]");
    expect(redacted.authorization).toBe("[redacted]");
    expect((redacted.nested as Record<string, unknown>).token).toBe("[redacted]");
    expect(redacted.ok).toBe("visible");
  });

  it("builds chat body with defaults", () => {
    const body = buildSarvamChatBody({
      messages: [{ role: "user", content: "hi" }],
    });
    expect(body.model).toBe(DEFAULT_SARVAM_CHAT_MODEL);
    expect(body.stream).toBe(false);
    expect(body.messages).toEqual([{ role: "user", content: "hi" }]);
  });

  it("estimates cost from usage", () => {
    const cost = estimateSarvamCostInr({
      audioSeconds: 60,
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      ttsChars: 1000,
    });
    expect(cost.sttInr).toBeCloseTo(0.49);
    expect(cost.chatInr).toBeCloseTo(35);
    expect(cost.ttsInr).toBeCloseTo(2);
    expect(cost.totalInr).toBeCloseTo(37.49);
  });
});
