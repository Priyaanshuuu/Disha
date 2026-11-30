import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PAGE_PLAN_API_KEY_ENV,
  PAGE_PLAN_ENDPOINT_ENV,
  PAGE_PLAN_MODEL_ENV,
} from "../app/api/page-plan/contract";
import { clearPagePlanCache } from "../app/api/page-plan/cache";
import { POST } from "../app/api/page-plan/route";
import { makePagePlanRequest, makeSnapshot } from "./page-plan.fixtures";

interface PlanResponseBody {
  turnId: string;
  targetId?: string;
  confidence: number;
  evidence: string;
  sayHi: string;
  sayEn: string;
  sayBn?: string;
  notFound?: boolean;
}

const original = {
  fetch: globalThis.fetch,
  apiKey: process.env[PAGE_PLAN_API_KEY_ENV],
  model: process.env[PAGE_PLAN_MODEL_ENV],
  endpoint: process.env[PAGE_PLAN_ENDPOINT_ENV],
};

const TEST_API_KEY = "pp-test-key";

let fetchMock: ReturnType<typeof vi.fn>;

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/page-plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function mockReasonerPlan(plan: unknown, delayMs = 0): void {
  fetchMock.mockImplementationOnce(async () => {
    if (delayMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(plan) } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });
}

async function readBody(response: Response): Promise<PlanResponseBody> {
  return (await response.json()) as PlanResponseBody;
}

function foundPlan(turnId: string) {
  return {
    turnId,
    targetId: "el-3",
    confidence: 0.93,
    evidence: "button Check status",
    sayHi: "Check status बटन दबाएँ।",
    sayEn: "Press Check status.",
  };
}

describe("POST /api/page-plan", () => {
  beforeEach(() => {
    clearPagePlanCache();
    process.env[PAGE_PLAN_API_KEY_ENV] = TEST_API_KEY;
    process.env[PAGE_PLAN_MODEL_ENV] = "test-strong-model";
    delete process.env[PAGE_PLAN_ENDPOINT_ENV];
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = original.fetch;
    restoreEnv(PAGE_PLAN_API_KEY_ENV, original.apiKey);
    restoreEnv(PAGE_PLAN_MODEL_ENV, original.model);
    restoreEnv(PAGE_PLAN_ENDPOINT_ENV, original.endpoint);
    vi.restoreAllMocks();
  });

  it("returns a zod-validated target confirmed in the live snapshot", async () => {
    mockReasonerPlan(foundPlan("turn-1"));

    const response = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-1" })),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Disha-Plan-Cache")).toBe("miss");
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("found");
    expect(response.headers.get("Server-Timing")).toMatch(
      /^page-plan;dur=\d+$/,
    );
    expect(body).toMatchObject(foundPlan("turn-1"));
    expect(body.notFound).toBeUndefined();
    expect(body).not.toHaveProperty("ok");
    expect(body).not.toHaveProperty("method");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(init.cache).toBe("no-store");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe(`Bearer ${TEST_API_KEY}`);
    const sent = JSON.parse(String(init.body)) as {
      model: string;
      response_format: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    expect(sent.model).toBe("test-strong-model");
    expect(sent.response_format).toEqual({ type: "json_object" });
    const promptJson = JSON.stringify(sent.messages);
    expect(promptJson).toContain("Check status");
    expect(promptJson).toContain("Aadhaar number");
    expect(promptJson).toContain("sayBn");
    expect(promptJson).toContain("Never hand off");
    expect(promptJson).toContain("continue after navigation");
    expect(promptJson).toContain("right page");
    expect(promptJson).toContain("empty selectorHints");
    expect(promptJson).not.toContain(TEST_API_KEY);
  });

  it("returns an honest not-found plan for an unknown target", async () => {
    mockReasonerPlan({
      turnId: "turn-2",
      notFound: true,
      confidence: 0.18,
      evidence: "no such control on the page",
      sayHi: "मुझे नहीं मिला।",
      sayEn: "I could not find it.",
    });

    const response = await POST(
      makeRequest(
        makePagePlanRequest({
          turnId: "turn-2",
          hint: "Delete my account",
          flowCard: undefined,
        }),
      ),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("not-found");
    expect(body.notFound).toBe(true);
    expect(body.targetId).toBeUndefined();
    expect(body.confidence).toBeLessThan(0.5);
    expect(body.sayHi).toContain("नहीं दिख रहा");
    expect(body.sayEn).toContain("can't see");
  });

  it("turns a low-confidence ambiguous match into one clarifying question", async () => {
    mockReasonerPlan({
      turnId: "turn-3",
      targetId: "el-3",
      confidence: 0.52,
      evidence: "two controls named Check status",
      sayHi: "दो विकल्प दिख रहे हैं।",
      sayEn: "Two options are visible.",
    });

    const response = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-3", hint: "status" })),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe(
      "low-confidence",
    );
    expect(body.notFound).toBe(true);
    expect(body.targetId).toBeUndefined();
    expect(body.confidence).toBeLessThan(0.5);
    expect(body.sayHi).toContain("कृपया बताएँ");
  });

  it("discards a target that drifted out of the live snapshot", async () => {
    mockReasonerPlan({
      turnId: "turn-4",
      targetId: "el-404",
      confidence: 0.96,
      evidence: "button Check status",
      sayHi: "Check status बटन दबाएँ।",
      sayEn: "Press Check status.",
    });

    const response = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-4" })),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("drift");
    expect(body.notFound).toBe(true);
    expect(body.targetId).toBeUndefined();
    expect(body.evidence).toContain("el-404");
  });

  it("reuses a signature-cached plan but keeps the current turnId", async () => {
    mockReasonerPlan(foundPlan("turn-5"));

    const first = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-5" })),
    );
    const second = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-6" })),
    );
    const secondBody = await readBody(second);

    expect(first.headers.get("X-Disha-Plan-Cache")).toBe("miss");
    expect(second.headers.get("X-Disha-Plan-Cache")).toBe("hit");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(secondBody.turnId).toBe("turn-6");
    expect(secondBody.targetId).toBe("el-3");
  });

  it("measures cold and cached route latency for one signature", async () => {
    mockReasonerPlan(foundPlan("turn-7"), 60);

    const coldStart = performance.now();
    const cold = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-7" })),
    );
    const coldMs = performance.now() - coldStart;

    const warmStart = performance.now();
    const warm = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-8" })),
    );
    const warmMs = performance.now() - warmStart;

    console.info(
      `[page-plan] measured latency: cold=${coldMs.toFixed(1)}ms cached=${warmMs.toFixed(1)}ms`,
    );

    expect(cold.headers.get("X-Disha-Plan-Cache")).toBe("miss");
    expect(warm.headers.get("X-Disha-Plan-Cache")).toBe("hit");
    expect(coldMs).toBeGreaterThanOrEqual(50);
    expect(warmMs).toBeLessThan(coldMs);
    const timing = warm.headers.get("Server-Timing") ?? "";
    const duration = Number(/dur=(\d+)/.exec(timing)?.[1]);
    expect(Number.isFinite(duration)).toBe(true);
  });

  it("rejects a malformed request before calling the reasoner", async () => {
    const response = await POST(
      makeRequest({ method: "page_plan", turnId: "turn-9" }),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns an honest not-found plan when the reasoner cannot be reached", async () => {
    fetchMock.mockRejectedValueOnce(new Error(`${TEST_API_KEY} network detail`));

    const response = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-10" })),
    );
    const text = await response.clone().text();
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("model-error");
    expect(body.notFound).toBe(true);
    expect(body.targetId).toBeUndefined();
    expect(text).not.toContain(TEST_API_KEY);
    expect(text).not.toContain("network detail");
  });

  it("returns a Bengali not-found plan when the reasoner cannot be reached", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network detail"));

    const response = await POST(
      makeRequest(
        makePagePlanRequest({ turnId: "turn-bn-1", language: "bn" }),
      ),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(body.notFound).toBe(true);
    expect(body.sayBn).toContain("আমি এই পেজে সেই অপশনটি দেখতে পাচ্ছি না");
  });

  it("returns an honest not-found plan when server config is missing", async () => {
    delete process.env[PAGE_PLAN_API_KEY_ENV];

    const response = await POST(
      makeRequest(makePagePlanRequest({ turnId: "turn-11" })),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("unconfigured");
    expect(body.notFound).toBe(true);
    expect(body.targetId).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an OTP request before calling the reasoner", async () => {
    const response = await POST(
      makeRequest(
        makePagePlanRequest({
          turnId: "turn-safety-1",
          language: "hi",
          hint: "OTP आया है, उसे भर दो",
        }),
      ),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("safety-refusal");
    expect(body.notFound).toBe(true);
    expect(body.targetId).toBeUndefined();
    expect(body.sayHi).toContain("OTP नहीं पढ़ूँगा");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a reasoner target that points at a sensitive live candidate", async () => {
    mockReasonerPlan({
      turnId: "turn-safety-2",
      targetId: "el-1",
      confidence: 0.96,
      evidence: "Aadhaar number",
      sayHi: "आधार संख्या भरें।",
      sayEn: "Enter the Aadhaar number.",
    });

    const response = await POST(
      makeRequest(
        makePagePlanRequest({
          turnId: "turn-safety-2",
          language: "hi",
          hint: "Aadhaar number",
          snapshot: makeSnapshot(),
        }),
      ),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("safety-refusal");
    expect(body.notFound).toBe(true);
    expect(body.targetId).toBeUndefined();
    expect(body.sayHi).toContain("यह आप खुद भरिए");
    expect(body.evidence).toContain("sensitive-live-candidate-rejected");
  });

  it("still guides a benign request that only mentions Aadhaar", async () => {
    mockReasonerPlan(foundPlan("turn-safety-3"));

    const response = await POST(
      makeRequest(
        makePagePlanRequest({
          turnId: "turn-safety-3",
          language: "hi",
          hint: "Aadhaar status check कहाँ है?",
        }),
      ),
    );
    const body = await readBody(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("found");
    expect(body.notFound).not.toBe(true);
    expect(body.targetId).toBe("el-3");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
