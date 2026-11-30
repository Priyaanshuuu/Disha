import { describe, expect, it } from "vitest";
import {
  ExtensionToHubMessageSchema,
  HubToExtensionMessageSchema,
  backendWebSocketUrl,
} from "./backend-protocol";

describe("backend bridge protocol", () => {
  it("maps http and https origins to ws and wss hub URLs", () => {
    expect(backendWebSocketUrl("http://localhost:3000/")).toBe(
      "ws://localhost:3000/bridge",
    );
    expect(backendWebSocketUrl("https://api.disha.test/base")).toBe(
      "wss://api.disha.test/bridge",
    );
  });

  it("accepts a hub bridge request", () => {
    const parsed = HubToExtensionMessageSchema.safeParse({
      type: "bridge_request",
      requestId: "http-1",
      request: {
        method: "page_snapshot",
        disha_session_id: "disha-1",
        turnId: "turn-1",
        reason: "Look at the page",
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts panel registration and structured responses", () => {
    expect(
      ExtensionToHubMessageSchema.safeParse({
        type: "panel_register",
        disha_session_id: "disha-1",
      }).success,
    ).toBe(true);
    expect(
      ExtensionToHubMessageSchema.safeParse({
        type: "response",
        requestId: "http-1",
        response: {
          ok: true,
          method: "page_snapshot",
          disha_session_id: "disha-1",
          turnId: "turn-1",
          snapshot: {
            url: "https://example.gov.in/",
            title: "Example",
            ts: 1,
            signature: "sig-1",
            candidates: [],
            text: "",
            truncated: false,
          },
        },
      }).success,
    ).toBe(true);
  });
});
