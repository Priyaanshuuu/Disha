import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/page/cancel/route";
import type { BridgeHub, HubSocket } from "../lib/bridge-hub";
import { resetBridgeHubForTests } from "../lib/bridge-runtime";

const SESSION = "disha-cancel-test";

class StubPanel implements HubSocket {
  readonly requests: unknown[] = [];
  private readonly handlers: Array<(raw: string) => void> = [];

  send(raw: string): void {
    const message = JSON.parse(raw) as { type: string; request?: unknown };
    if (message.type === "bridge_request") {
      this.requests.push(message.request);
    }
  }

  onMessage(handler: (raw: string) => void): void {
    this.handlers.push(handler);
  }

  onClose(): void {
    // No teardown needed in this stub.
  }

  close(): void {
    // No teardown needed in this stub.
  }

  receive(message: unknown): void {
    for (const handler of this.handlers) {
      handler(JSON.stringify(message));
    }
  }
}

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/page/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

let hub: BridgeHub;

describe("POST /api/page/cancel", () => {
  beforeEach(() => {
    hub = resetBridgeHubForTests();
  });

  afterEach(() => {
    hub.close();
  });

  it("rejects an invalid session id", async () => {
    const response = await POST(makeRequest({ disha_session_id: "bad id" }));
    expect(response.status).toBe(400);
  });

  it("cancels every in-flight turn for the session", async () => {
    const panel = new StubPanel();
    hub.connect(panel);
    panel.receive({ type: "panel_register", disha_session_id: SESSION });

    const pending = hub.invoke({
      method: "page_scroll",
      disha_session_id: SESSION,
      turnId: "turn-1",
      id: "el-1",
      block: "center",
    });
    await vi.waitFor(() => expect(panel.requests).toHaveLength(1));

    const response = await POST(
      makeRequest({
        disha_session_id: SESSION,
        turnId: "turn-1",
        reason: "Caller interrupted",
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      cancelled: 1,
      turnId: "turn-1",
    });
    await expect(pending).resolves.toMatchObject({
      ok: false,
      error: { code: "INTERRUPTED" },
    });
  });
});
