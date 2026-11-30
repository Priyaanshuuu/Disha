import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/bolna-session/route";
import { BOLNA_SESSION_ENDPOINT } from "../app/api/bolna-session/session";

const validSession = {
  run_id: "run-123",
  agent_id: "agent-from-bolna",
  sip_username: "sip-user",
  sip_password: "sip-secret-from-bolna",
  sip_domain: "sip.example.test",
  wss_url: "wss://example.test/ws",
  sip_register: true,
  expires_in: 120,
  ice_servers: [{ urls: "stun:stun.example.test:3478" }],
};

const original = {
  fetch: globalThis.fetch,
  apiKey: process.env.BOLNA_API_KEY,
  agentId: process.env.BOLNA_AGENT_ID,
};

let fetchMock: ReturnType<typeof vi.fn>;

function restoreEnv(
  name: "BOLNA_API_KEY" | "BOLNA_AGENT_ID",
  value: string | undefined,
): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function makeRequest(
  body: unknown = {
    user_data: { disha_session_id: "disha-test-123" },
  },
): Request {
  return new Request("http://localhost/api/bolna-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/bolna-session", () => {
  beforeEach(() => {
    process.env.BOLNA_API_KEY = "bn-test-key";
    process.env.BOLNA_AGENT_ID = "agent-test";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = original.fetch;
    restoreEnv("BOLNA_API_KEY", original.apiKey);
    restoreEnv("BOLNA_AGENT_ID", original.agentId);
    vi.restoreAllMocks();
  });

  it("mints a short-lived session with server-side credentials and userData", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(validSession), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(validSession);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(BOLNA_SESSION_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");

    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer bn-test-key");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({
      agent_id: "agent-test",
      user_data: {
        disha_session_id: "disha-test-123",
        disha_grounding: { available: false },
      },
    });
  });

  it("injects an approved crawl card as call-time grounding for the active page", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(validSession), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const response = await POST(
      makeRequest({
        user_data: {
          disha_session_id: "disha-test-456",
          agent_language: "hi",
          page_url: "https://uidai.gov.in/",
          page_title: "UIDAI",
        },
      }),
    );

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(String(init.body)) as {
      user_data: {
        page_url: string;
        disha_grounding: {
          available: boolean;
          cardId?: string;
          portal?: string;
          labels?: string[];
          steps?: Array<{ intent: string; labels: string[]; sensitive: boolean }>;
        };
      };
    };
    expect(sentBody.user_data.page_url).toBe("https://uidai.gov.in/");
    expect(sentBody.user_data.disha_grounding.available).toBe(true);
    expect(sentBody.user_data.disha_grounding.cardId).toBe(
      "uidai-check-update-status",
    );
    expect(sentBody.user_data.disha_grounding.labels).toContain(
      "Check Update Status",
    );
    // Crawl text is a hint only: no spoken "say" text is injected.
    expect(JSON.stringify(sentBody.user_data.disha_grounding)).not.toContain(
      "लिंक दिख रहा है",
    );
  });

  it("rejects a request without a valid disha_session_id before calling Bolna", async () => {
    const response = await POST(
      makeRequest({ user_data: { disha_session_id: "not-a-disha-id" } }),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not call Bolna when server configuration is missing", async () => {
    delete process.env.BOLNA_API_KEY;

    const response = await POST(makeRequest());
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toContain("BOLNA_API_KEY");
    expect(body).toContain("BOLNA_AGENT_ID");
    expect(body).not.toContain("bn-test-key");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not forward upstream error details or credentials to the panel", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("upstream detail: bn-upstream-secret", { status: 429 }),
    );

    const response = await POST(makeRequest());
    const body = await response.text();

    expect(response.status).toBe(429);
    expect(body).not.toContain("upstream detail");
    expect(body).not.toContain("bn-test-key");
    expect(body).not.toContain("bn-upstream-secret");
  });

  it("rejects a mint response that is not a short-lived Bolna session", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ...validSession, expires_in: 3600 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const response = await POST(makeRequest());

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("3600");
  });

  it("returns a safe error when the mint request fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network details bn-test-key"));

    const response = await POST(makeRequest());
    const body = await response.text();

    expect(response.status).toBe(502);
    expect(body).not.toContain("bn-test-key");
    expect(body).not.toContain("network details");
  });
});
