import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBridgeHub, type BridgeHub, type HubSocket } from "../lib/bridge-hub";

class FakeHubSocket implements HubSocket {
  readonly messages: unknown[] = [];
  private readonly messageHandlers: Array<(raw: string) => void> = [];
  private readonly closeHandlers: Array<() => void> = [];
  closed = false;

  send(raw: string): void {
    if (!this.closed) {
      this.messages.push(JSON.parse(raw));
    }
  }

  onMessage(handler: (raw: string) => void): void {
    this.messageHandlers.push(handler);
  }

  onClose(handler: () => void): void {
    this.closeHandlers.push(handler);
  }

  receive(message: unknown): void {
    for (const handler of this.messageHandlers) {
      handler(JSON.stringify(message));
    }
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    for (const handler of this.closeHandlers) {
      handler();
    }
  }

  clear(): void {
    this.messages.length = 0;
  }
}

const snapshot = {
  url: "http://portal.test/status",
  title: "Status portal",
  ts: 1,
  signature: "sig-1",
  candidates: [],
  text: "",
  truncated: false,
};

function scrollRequest(sessionId: string, turnId: string) {
  return {
    method: "page_scroll" as const,
    disha_session_id: sessionId,
    turnId,
    id: "el-1",
    block: "center" as const,
  };
}

function scrollResponse(sessionId: string, turnId: string) {
  return {
    ok: true as const,
    method: "page_scroll" as const,
    disha_session_id: sessionId,
    turnId,
  };
}

let hub: BridgeHub;

describe("bridge hub", () => {
  beforeEach(() => {
    hub = createBridgeHub({ requestTimeoutMs: 1_000 });
  });

  afterEach(() => {
    hub.close();
    vi.useRealTimers();
  });

  it("routes requests only to the panel registered for that session", () => {
    const panelA = new FakeHubSocket();
    const panelB = new FakeHubSocket();
    const caller = new FakeHubSocket();
    hub.connect(panelA);
    hub.connect(panelB);
    hub.connect(caller);

    panelA.receive({ type: "panel_register", disha_session_id: "disha-a" });
    panelB.receive({ type: "panel_register", disha_session_id: "disha-b" });

    const requestA = scrollRequest("disha-a", "turn-1");
    caller.receive({ type: "invoke", requestId: "req-a", request: requestA });
    expect(panelA.messages).toEqual([
      { type: "bridge_request", requestId: "req-a", request: requestA },
    ]);
    expect(panelB.messages).toEqual([]);

    panelA.receive({
      type: "response",
      requestId: "req-a",
      response: scrollResponse("disha-a", "turn-1"),
    });
    expect(caller.messages).toEqual([
      {
        type: "bridge_response",
        requestId: "req-a",
        response: scrollResponse("disha-a", "turn-1"),
      },
    ]);

    panelA.clear();
    caller.clear();
    const requestB = scrollRequest("disha-b", "turn-2");
    caller.receive({ type: "invoke", requestId: "req-b", request: requestB });
    expect(panelB.messages).toEqual([
      { type: "bridge_request", requestId: "req-b", request: requestB },
    ]);
    expect(panelA.messages).toEqual([]);
  });

  it("ignores a response from a stale turn", () => {
    const panel = new FakeHubSocket();
    const caller = new FakeHubSocket();
    hub.connect(panel);
    hub.connect(caller);
    panel.receive({ type: "panel_register", disha_session_id: "disha-a" });

    caller.receive({
      type: "invoke",
      requestId: "req-1",
      request: scrollRequest("disha-a", "turn-1"),
    });
    caller.receive({
      type: "invoke",
      requestId: "req-2",
      request: scrollRequest("disha-a", "turn-2"),
    });

    expect(caller.messages[0]).toMatchObject({
      requestId: "req-1",
      response: { ok: false, error: { code: "STALE_TURN" } },
    });
    expect(panel.messages).toHaveLength(2);

    panel.receive({
      type: "response",
      requestId: "req-1",
      response: scrollResponse("disha-a", "turn-1"),
    });
    expect(caller.messages).toHaveLength(1);

    panel.receive({
      type: "response",
      requestId: "req-2",
      response: scrollResponse("disha-a", "turn-2"),
    });
    expect(caller.messages[1]).toEqual({
      type: "bridge_response",
      requestId: "req-2",
      response: scrollResponse("disha-a", "turn-2"),
    });
  });

  it("cancels pending turns and drops late replies after an interruption", () => {
    const panel = new FakeHubSocket();
    const caller = new FakeHubSocket();
    hub.connect(panel);
    hub.connect(caller);
    panel.receive({ type: "panel_register", disha_session_id: "disha-a" });

    caller.receive({
      type: "invoke",
      requestId: "req-1",
      request: scrollRequest("disha-a", "turn-1"),
    });
    expect(hub.cancelSession("disha-a")).toBe(1);
    expect(caller.messages[0]).toMatchObject({
      requestId: "req-1",
      response: { ok: false, error: { code: "INTERRUPTED" } },
    });

    panel.receive({
      type: "response",
      requestId: "req-1",
      response: scrollResponse("disha-a", "turn-1"),
    });
    expect(caller.messages).toHaveLength(1);

    const request2 = scrollRequest("disha-a", "turn-2");
    caller.receive({ type: "invoke", requestId: "req-2", request: request2 });
    expect(panel.messages).toContainEqual({
      type: "bridge_request",
      requestId: "req-2",
      request: request2,
    });
    panel.receive({
      type: "response",
      requestId: "req-2",
      response: scrollResponse("disha-a", "turn-2"),
    });
    expect(caller.messages[1]).toMatchObject({
      requestId: "req-2",
      response: { ok: true, turnId: "turn-2" },
    });
  });

  it("fails in-flight work on panel disconnect and routes after reconnect", () => {
    const panel1 = new FakeHubSocket();
    const panel2 = new FakeHubSocket();
    const caller = new FakeHubSocket();
    hub.connect(panel1);
    hub.connect(panel2);
    hub.connect(caller);

    panel1.receive({ type: "panel_register", disha_session_id: "disha-a" });
    caller.receive({
      type: "invoke",
      requestId: "req-1",
      request: scrollRequest("disha-a", "turn-1"),
    });

    panel1.close();
    expect(caller.messages[0]).toMatchObject({
      requestId: "req-1",
      response: { ok: false, error: { code: "PANEL_DISCONNECTED" } },
    });

    panel2.receive({ type: "panel_register", disha_session_id: "disha-a" });
    const request2 = scrollRequest("disha-a", "turn-2");
    caller.receive({ type: "invoke", requestId: "req-2", request: request2 });
    expect(panel2.messages).toEqual([
      { type: "bridge_request", requestId: "req-2", request: request2 },
    ]);

    panel2.receive({
      type: "response",
      requestId: "req-2",
      response: scrollResponse("disha-a", "turn-2"),
    });
    expect(caller.messages[1]).toMatchObject({
      requestId: "req-2",
      response: { ok: true, turnId: "turn-2" },
    });
  });

  it("times out a request that receives no panel response", () => {
    vi.useFakeTimers();
    hub.close();
    hub = createBridgeHub({ requestTimeoutMs: 100 });

    const panel = new FakeHubSocket();
    const caller = new FakeHubSocket();
    hub.connect(panel);
    hub.connect(caller);
    panel.receive({ type: "panel_register", disha_session_id: "disha-a" });

    caller.receive({
      type: "invoke",
      requestId: "req-timeout",
      request: scrollRequest("disha-a", "turn-1"),
    });
    vi.advanceTimersByTime(99);
    expect(caller.messages).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(caller.messages[0]).toMatchObject({
      requestId: "req-timeout",
      response: { ok: false, error: { code: "TIMEOUT" } },
    });
  });

  it("routes every Step 8 method and stores panel page_state events", () => {
    const panel = new FakeHubSocket();
    const caller = new FakeHubSocket();
    hub.connect(panel);
    hub.connect(caller);
    panel.receive({ type: "panel_register", disha_session_id: "disha-a" });

    const cases = [
      {
        request: {
          method: "page_snapshot" as const,
          disha_session_id: "disha-a",
          turnId: "turn-1",
          reason: "Find the status button",
        },
        response: {
          ok: true as const,
          method: "page_snapshot" as const,
          disha_session_id: "disha-a",
          turnId: "turn-1",
          snapshot,
        },
      },
      {
        request: {
          method: "page_highlight" as const,
          disha_session_id: "disha-a",
          turnId: "turn-2",
          id: "el-1",
          tooltip: "यहाँ क्लिक करें",
          lang: "hi",
          durationMs: 2_000,
        },
        response: {
          ok: true as const,
          method: "page_highlight" as const,
          disha_session_id: "disha-a",
          turnId: "turn-2",
          visible: true,
        },
      },
      {
        request: scrollRequest("disha-a", "turn-3"),
        response: scrollResponse("disha-a", "turn-3"),
      },
      {
        request: {
          method: "page_describe" as const,
          disha_session_id: "disha-a",
          turnId: "turn-4",
          id: "el-1",
        },
        response: {
          ok: true as const,
          method: "page_describe" as const,
          disha_session_id: "disha-a",
          turnId: "turn-4",
          name: "Check status",
          role: "button",
          context: "Primary action",
        },
      },
      {
        request: {
          method: "page_state" as const,
          disha_session_id: "disha-a",
          signature: "sig-1",
          url: "http://portal.test/status",
        },
        response: {
          ok: true as const,
          method: "page_state" as const,
          disha_session_id: "disha-a",
          turnId: "state",
        },
      },
    ];

    cases.forEach((testCase, index) => {
      const requestId = `req-${index}`;
      caller.receive({ type: "invoke", requestId, request: testCase.request });
      expect(panel.messages[index]).toEqual({
        type: "bridge_request",
        requestId,
        request: testCase.request,
      });
      panel.receive({
        type: "response",
        requestId,
        response: testCase.response,
      });
      expect(caller.messages[index]).toEqual({
        type: "bridge_response",
        requestId,
        response: testCase.response,
      });
    });

    const pageStateEvent = {
      method: "page_state" as const,
      disha_session_id: "disha-a",
      signature: "sig-2",
      url: "http://portal.test/status",
    };
    panel.receive({ type: "page_state", event: pageStateEvent });
    expect(hub.getPageState("disha-a")).toEqual(pageStateEvent);
    expect(panel.messages.at(-1)).toEqual({
      type: "page_state_ack",
      disha_session_id: "disha-a",
      ok: true,
    });
  });
});
