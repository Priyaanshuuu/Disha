import { afterAll, describe, expect, it } from "vitest";
import {
  BOLNA_CREATE_AGENT_ENDPOINT,
  buildDishaAgentConfig,
} from "../src/generate-agent-config";
import { DEMO_VOICE } from "../src/voice-catalog";

/**
 * Creates one temporary Bolna agent, verifies the 201 response, then deletes
 * it. This mutates the account briefly; run it only as an explicit check.
 * The Bolna key is read from the environment and is never printed.
 */
const apiKey = process.env.BOLNA_API_KEY;
if (!apiKey) {
  throw new Error(
    "BOLNA_API_KEY is missing. Put a Bolna key in the root .env.local file.",
  );
}

const headers = {
  Authorization: `Bearer ${apiKey}`,
  "Content-Type": "application/json",
  Accept: "application/json",
};

let createdAgentId: string | undefined;

describe("authenticated Bolna create-agent check", () => {
  afterAll(async () => {
    if (!createdAgentId) {
      return;
    }

    const response = await fetch(
      `${BOLNA_CREATE_AGENT_ENDPOINT}/${createdAgentId}`,
      {
        method: "DELETE",
        headers,
        signal: AbortSignal.timeout(20_000),
      },
    );
    const body = (await response.json()) as {
      message?: string;
      state?: string;
    };

    expect(response.status).toBe(200);
    expect(body.state ?? body.message).toBeTruthy();
    console.log(`deleted test agent=${createdAgentId} state=${body.state ?? "ok"}`);
  });

  it("creates and validates one temporary agent", async () => {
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
      headers,
      body: JSON.stringify(config),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();

    expect(response.status, text).toBe(201);

    const created = JSON.parse(text) as {
      agent_id?: string;
      state?: string;
      version_id?: string;
    };

    // Register cleanup before assertions so a failed check cannot leak an agent.
    createdAgentId = created.agent_id;
    expect(created.agent_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(created.state).toBe("created");
    if (created.version_id !== undefined) {
      expect(created.version_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
    }

    console.log(
      `created test agent=${created.agent_id} state=${created.state} version=${created.version_id ?? "not-returned"}`,
    );
  });
});
