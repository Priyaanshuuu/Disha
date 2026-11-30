import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BridgeResponseSchema, redactedSnapshotFixture } from "@disha/shared";
import {
  PAGE_PLAN_API_KEY_ENV,
  PAGE_PLAN_ENDPOINT_ENV,
  PAGE_PLAN_MODEL_ENV,
} from "../app/api/page-plan/contract";
import { clearPagePlanCache } from "../app/api/page-plan/cache";
import { POST as postDescribe } from "../app/api/page/describe/route";
import { POST as postHighlight } from "../app/api/page/highlight/route";
import { POST as postPagePlan } from "../app/api/page/plan/route";
import { POST as postScroll } from "../app/api/page/scroll/route";
import { POST as postSnapshot } from "../app/api/page/snapshot/route";
import type { BridgeHub, HubSocket } from "../lib/bridge-hub";
import { resetBridgeHubForTests } from "../lib/bridge-runtime";

const SESSION = "disha-step-10";
const TEST_API_KEY = "pp-step-10-key";

const original = {
  fetch: globalThis.fetch,
  apiKey: process.env[PAGE_PLAN_API_KEY_ENV],
  model: process.env[PAGE_PLAN_MODEL_ENV],
  endpoint: process.env[PAGE_PLAN_ENDPOINT_ENV],
};

interface PanelMessage {
  type: string;
  requestId?: string;
  request?: unknown;
}

class StubPanel implements HubSocket {
  readonly messages: PanelMessage[] = [];
  private readonly messageHandlers: Array<(raw: string) => void> = [];
  private readonly closeHandlers: Array<() => void> = [];

  send(raw: string): void {
    this.messages.push(JSON.parse(raw) as PanelMessage);
  }

  onMessage(handler: (raw: string) => void): void {
    this.messageHandlers.push(handler);
  }

  onClose(handler: () => void): void {
    this.closeHandlers.push(handler);
  }

  close(): void {
    for (const handler of this.closeHandlers) {
      handler();
    }
  }

  receive(message: unknown): void {
    for (const handler of this.messageHandlers) {
      handler(JSON.stringify(message));
    }
  }

  get bridgeRequests(): PanelMessage[] {
    return this.messages.filter((message) => message.type === "bridge_request");
  }

  respond(requestId: string, response: unknown): void {
    this.receive({ type: "response", requestId, response });
  }
}

function makeRequest(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function mockReasonerPlan(plan: unknown): void {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementationOnce(async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(plan) } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
}

function foundPlan(turnId: string) {
  return {
    turnId,
    targetId: "el-3",
    confidence: 0.94,
    evidence: "button Check status",
    sayHi: "Check status बटन दबाएँ।",
    sayEn: "Press Check status.",
  };
}

async function nextBridgeRequest(panel: StubPanel): Promise<PanelMessage> {
  await vi.waitFor(() => {
    expect(panel.bridgeRequests.length).toBeGreaterThan(0);
  });
  return panel.bridgeRequests[0]!;
}

let hub: BridgeHub;
let panel: StubPanel;
let fetchMock: ReturnType<typeof vi.fn>;

describe("Bolna page function routes", () => {
  beforeEach(() => {
    hub = resetBridgeHubForTests({ requestTimeoutMs: 1_000 });
    panel = new StubPanel();
    hub.connect(panel);
    panel.receive({ type: "panel_register", disha_session_id: SESSION });
    clearPagePlanCache();
    process.env[PAGE_PLAN_API_KEY_ENV] = TEST_API_KEY;
    process.env[PAGE_PLAN_MODEL_ENV] = "test-strong-model";
    delete process.env[PAGE_PLAN_ENDPOINT_ENV];
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    hub.close();
    globalThis.fetch = original.fetch;
    restoreEnv(PAGE_PLAN_API_KEY_ENV, original.apiKey);
    restoreEnv(PAGE_PLAN_MODEL_ENV, original.model);
    restoreEnv(PAGE_PLAN_ENDPOINT_ENV, original.endpoint);
    vi.restoreAllMocks();
  });

  it("routes page_snapshot through the panel and returns the bridge response", async () => {
    const responseBody = {
      ok: true as const,
      method: "page_snapshot" as const,
      disha_session_id: SESSION,
      turnId: "turn-1",
      snapshot: structuredClone(redactedSnapshotFixture),
    };
    const routePromise = postSnapshot(
      makeRequest("/api/page/snapshot", {
        disha_session_id: SESSION,
        turn_id: "turn-1",
        reason: "Find the status control",
        hint: "status",
      }),
    );
    const request = await nextBridgeRequest(panel);
    expect(request.request).toEqual({
      method: "page_snapshot",
      disha_session_id: SESSION,
      turnId: "turn-1",
      reason: "Find the status control",
      hint: "status",
    });

    panel.respond(request.requestId!, responseBody);
    const response = await routePromise;

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(responseBody);
  });

  it("routes page_highlight through the panel", async () => {
    const responseBody = {
      ok: true as const,
      method: "page_highlight" as const,
      disha_session_id: SESSION,
      turnId: "turn-2",
      visible: true,
    };
    const routePromise = postHighlight(
      makeRequest("/api/page/highlight", {
        disha_session_id: SESSION,
        turn_id: "turn-2",
        id: "el-3",
        tooltip: "Check status",
        lang: "hi",
        duration_ms: 2_000,
      }),
    );
    const request = await nextBridgeRequest(panel);
    expect(request.request).toEqual({
      method: "page_highlight",
      disha_session_id: SESSION,
      turnId: "turn-2",
      id: "el-3",
      tooltip: "Check status",
      lang: "hi",
      durationMs: 2_000,
    });

    panel.respond(request.requestId!, responseBody);
    expect(await (await routePromise).json()).toEqual(responseBody);
  });

  it("routes page_scroll through the panel", async () => {
    const responseBody = {
      ok: true as const,
      method: "page_scroll" as const,
      disha_session_id: SESSION,
      turnId: "turn-3",
    };
    const routePromise = postScroll(
      makeRequest("/api/page/scroll", {
        disha_session_id: SESSION,
        turn_id: "turn-3",
        id: "el-3",
        block: "center",
      }),
    );
    const request = await nextBridgeRequest(panel);
    expect(request.request).toEqual({
      method: "page_scroll",
      disha_session_id: SESSION,
      turnId: "turn-3",
      id: "el-3",
      block: "center",
    });

    panel.respond(request.requestId!, responseBody);
    expect(await (await routePromise).json()).toEqual(responseBody);
  });

  it("routes page_describe through the panel", async () => {
    const responseBody = {
      ok: true as const,
      method: "page_describe" as const,
      disha_session_id: SESSION,
      turnId: "turn-4",
      name: "Check status",
      role: "button",
      context: "Status portal",
    };
    const routePromise = postDescribe(
      makeRequest("/api/page/describe", {
        disha_session_id: SESSION,
        turn_id: "turn-4",
        id: "el-3",
      }),
    );
    const request = await nextBridgeRequest(panel);
    expect(request.request).toEqual({
      method: "page_describe",
      disha_session_id: SESSION,
      turnId: "turn-4",
      id: "el-3",
    });

    panel.respond(request.requestId!, responseBody);
    expect(await (await routePromise).json()).toEqual(responseBody);
  });

  it("fetches a fresh snapshot and returns the strong reasoner plan", async () => {
    mockReasonerPlan(foundPlan("turn-plan"));
    const routePromise = postPagePlan(
      makeRequest("/api/page/plan", {
        disha_session_id: SESSION,
        turn_id: "turn-plan",
        language: "hi",
        hint: "Check application status",
      }),
    );
    const request = await nextBridgeRequest(panel);
    expect(request.request).toMatchObject({
      method: "page_snapshot",
      disha_session_id: SESSION,
      turnId: "turn-plan",
      hint: "Check application status",
    });

    panel.respond(request.requestId!, {
      ok: true,
      method: "page_snapshot",
      disha_session_id: SESSION,
      turnId: "turn-plan",
      snapshot: structuredClone(redactedSnapshotFixture),
    });
    const response = await routePromise;

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe("found");
    expect(await response.json()).toMatchObject(foundPlan("turn-plan"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("attaches the approved UIDAI flow card to the Bolna page_plan request", async () => {
    mockReasonerPlan(foundPlan("turn-uidai"));
    const routePromise = postPagePlan(
      makeRequest("/api/page/plan", {
        disha_session_id: SESSION,
        turn_id: "turn-uidai",
        language: "hi",
        hint: "check update status",
      }),
    );
    const request = await nextBridgeRequest(panel);
    panel.respond(request.requestId!, {
      ok: true,
      method: "page_snapshot",
      disha_session_id: SESSION,
      turnId: "turn-uidai",
      snapshot: {
        ...structuredClone(redactedSnapshotFixture),
        url: "https://uidai.gov.in/",
        title: "UIDAI — Unique Identification Authority of India",
      },
    });
    const response = await routePromise;

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Flow-Card")).toBe(
      "uidai-check-update-status",
    );
    expect(response.headers.get("X-Disha-Card-Drift")).toBe("none");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    const plannerPayload = JSON.parse(sent.messages[1]!.content) as {
      approvedFlowCard: { id: string } | null;
    };
    expect(plannerPayload.approvedFlowCard?.id).toBe(
      "uidai-check-update-status",
    );
  });

  it("returns a timeout bridge response when the panel does not reply", async () => {
    hub.close();
    hub = resetBridgeHubForTests({ requestTimeoutMs: 25 });
    panel = new StubPanel();
    hub.connect(panel);
    panel.receive({ type: "panel_register", disha_session_id: SESSION });

    const response = await postSnapshot(
      makeRequest("/api/page/snapshot", {
        disha_session_id: SESSION,
        turn_id: "turn-timeout",
        reason: "Find the status control",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: false,
      method: "page_snapshot",
      disha_session_id: SESSION,
      turnId: "turn-timeout",
      error: { code: "TIMEOUT" },
    });
    expect(BridgeResponseSchema.safeParse(body).success).toBe(true);
  });

  it("degrades a page_plan snapshot timeout into an honest not-found plan", async () => {
    hub.close();
    hub = resetBridgeHubForTests({ requestTimeoutMs: 25 });
    panel = new StubPanel();
    hub.connect(panel);
    panel.receive({ type: "panel_register", disha_session_id: SESSION });

    const response = await postPagePlan(
      makeRequest("/api/page/plan", {
        disha_session_id: SESSION,
        turn_id: "turn-plan-timeout",
        language: "en",
        hint: "Check application status",
      }),
    );
    const body = (await response.json()) as {
      notFound?: boolean;
      turnId: string;
      sayEn: string;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Disha-Plan-Reason")).toBe(
      "snapshot-unavailable",
    );
    expect(body.notFound).toBe(true);
    expect(body.turnId).toBe("turn-plan-timeout");
    expect(body.sayEn).toContain("can't see that option");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("generates a turn id when Bolna omits or leaves it unsubstituted", async () => {
    const responseBody = {
      ok: true as const,
      method: "page_scroll" as const,
      disha_session_id: SESSION,
      turnId: "generated",
    };
    const routePromise = postScroll(
      makeRequest("/api/page/scroll", {
        disha_session_id: SESSION,
        turn_id: "%(turn_id)s",
        id: "el-3",
        block: "nearest",
      }),
    );
    const request = await nextBridgeRequest(panel);
    const turnId = (request.request as { turnId: string }).turnId;

    expect(turnId).toMatch(/^turn-/);
    panel.respond(request.requestId!, {
      ...responseBody,
      turnId,
    });
    const response = await routePromise;

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, turnId });
  });
});
