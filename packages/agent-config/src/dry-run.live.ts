import { describe, expect, it } from "vitest";
import {
  BOLNA_CREATE_AGENT_ENDPOINT,
  buildDishaAgentConfig,
} from "./generate-agent-config";
import { DEMO_VOICE } from "./voice-catalog";

/**
 * Deliberately unauthenticated. This proves the generated body reaches
 * Bolna's create-agent endpoint and that the only failure is authentication.
 * No API key is read, stored or sent.
 */
describe("Bolna create-agent dry run", () => {
  it("fails only on authentication when no key is sent", async () => {
    const config = buildDishaAgentConfig({
      language: "hi",
      voice: {
        name: DEMO_VOICE.name,
        voiceId: DEMO_VOICE.voiceId,
      },
      apiOrigin: "https://api.disha.test",
    });

    const response = await fetch(BOLNA_CREATE_AGENT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
      signal: AbortSignal.timeout(20_000),
    });
    const body = await response.text();

    expect(response.status).toBe(401);
    expect(body.toLowerCase()).toContain("access token not provided");
    expect(body.toLowerCase()).not.toContain("agent_id");
  });
});
