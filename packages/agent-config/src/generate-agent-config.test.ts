import { describe, expect, it } from "vitest";
import { buildDishaAgentConfig } from "./generate-agent-config";
import { DEMO_VOICE } from "./voice-catalog";

const baseInput = {
  language: "hi" as const,
  voice: {
    name: DEMO_VOICE.name,
    voiceId: DEMO_VOICE.voiceId,
  },
  apiOrigin: "https://api.disha.test",
};

describe("buildDishaAgentConfig", () => {
  it("builds a schema-valid POST /v2/agent body for Hindi", () => {
    const config = buildDishaAgentConfig(baseInput);
    const task = config.agent_config.tasks[0]!;
    const toolsConfig = task.tools_config;
    const tools = toolsConfig.api_tools.tools;

    expect(config.agent_config.agent_name).toBe("disha-v1");
    expect(task.task_type).toBe("conversation");
    expect(task.toolchain.pipelines).toEqual([
      ["transcriber", "llm", "synthesizer"],
    ]);
    expect(toolsConfig.transcriber.provider).toBe("soniox");
    expect(toolsConfig.transcriber.model).toBe("stt-rt-v6");
    expect(toolsConfig.transcriber.language).toBe("hi");
    expect(toolsConfig.transcriber.endpointing).toBe(450);
    expect(task.task_config?.number_of_words_for_interruption).toBe(2);
    expect(toolsConfig.llm_agent.llm_config.temperature).toBe(1);
    expect(toolsConfig.synthesizer.provider_config.model).toBe(
      "bulbul:v4-flash",
    );
    expect(toolsConfig.synthesizer.provider_config.voice).toBe(
      "Simran (Customer) [code-mixed]",
    );
    expect(toolsConfig.synthesizer.provider_config.voice_id).toBe(
      "simran_enhi_customer",
    );
    expect(toolsConfig.input).toEqual({
      provider: "freeswitch",
      format: "linear16",
    });
    expect(toolsConfig.output).toEqual(toolsConfig.input);
    expect(tools.map((tool) => tool.name)).toEqual([
      "page_plan",
      "page_snapshot",
      "page_highlight",
      "page_scroll",
      "page_describe",
    ]);
    expect(tools.every((tool) => tool.key === "custom_task")).toBe(true);
    expect(tools[0]?.value.url).toBe("https://api.disha.test/api/page/plan");
    expect(tools[0]?.pre_call_message).toBe("एक सेकंड, मैं पेज देख रहा हूँ…");
    expect(toolsConfig.api_tools.tools_params.page_plan).toEqual(
      tools[0]?.value,
    );
    expect(config.agent_prompts.task_1.system_prompt).toContain(
      "{{disha_session_id}}",
    );
  });

  it("uses the supplied English voice and endpointing override", () => {
    const config = buildDishaAgentConfig({
      ...baseInput,
      language: "en",
      endpointingMs: 250,
    });
    const toolsConfig = config.agent_config.tasks[0]!.tools_config;

    expect(toolsConfig.transcriber.language).toBe("en");
    expect(toolsConfig.transcriber.endpointing).toBe(250);
    expect(toolsConfig.synthesizer.provider_config.language).toBe("en");
    expect(config.agent_config.agent_welcome_message).toContain("Hello");
  });

  it("builds a Bengali config with Sarvam STT and Bulbul v4 Flash", () => {
    const config = buildDishaAgentConfig({
      ...baseInput,
      language: "bn",
      voice: {
        name: "Bengali Test Voice",
        voiceId: "bn_test_voice",
      },
    });
    const task = config.agent_config.tasks[0]!;
    const toolsConfig = task.tools_config;

    expect(toolsConfig.transcriber.provider).toBe("sarvam");
    expect(toolsConfig.transcriber.model).toBe("saaras:v4");
    expect(toolsConfig.transcriber.language).toBe("bn");
    expect(toolsConfig.transcriber.endpointing).toBe(300);
    expect(toolsConfig.synthesizer.provider_config.model).toBe(
      "bulbul:v4-flash",
    );
    expect(toolsConfig.synthesizer.provider_config.language).toBe("bn");
    expect(toolsConfig.api_tools.tools[0]?.pre_call_message).toContain("পেজ");
    expect(config.agent_config.agent_welcome_message).toContain("নমস্কার");
    const prompt = config.agent_prompts.task_1.system_prompt;
    expect(prompt).toContain("sayBn");
    expect(prompt).toContain("Never hand off");
    expect(prompt).toContain("Never solve CAPTCHA");
    expect(prompt).toContain("page_plan returns notFound with an exact refusal");
    expect(prompt).toContain("यह आप खुद भरिए");
    expect(prompt).toContain("good day");
    expect(prompt).toContain("right page");
    expect(prompt).toContain("call page_plan again");
    expect(prompt).toContain("{{disha_grounding}}");
  });

  it("uses explicit endpointing and interruption tuning", () => {
    const config = buildDishaAgentConfig({
      ...baseInput,
      endpointingMs: 350,
      interruptionWords: 1,
    });
    const task = config.agent_config.tasks[0]!;

    expect(task.tools_config.transcriber.endpointing).toBe(350);
    expect(task.task_config?.number_of_words_for_interruption).toBe(1);
    const prompt = config.agent_prompts.task_1.system_prompt;
    expect(prompt).toContain("हाँ-हाँ");
    expect(prompt).toContain("रुको");
  });

  it("accepts a local development API origin", () => {
    const config = buildDishaAgentConfig({
      ...baseInput,
      apiOrigin: "http://localhost:3000/",
    });
    const tools = config.agent_config.tasks[0]!.tools_config.api_tools.tools;

    expect(tools[0]?.value.url).toBe("http://localhost:3000/api/page/plan");
  });

  it("rejects an insecure non-local tool origin", () => {
    expect(() =>
      buildDishaAgentConfig({
        ...baseInput,
        apiOrigin: "http://api.disha.test",
      }),
    ).toThrow();
  });

  it("rejects a language outside the configured panel languages", () => {
    expect(() =>
      buildDishaAgentConfig({
        ...baseInput,
        language: "ta" as "hi",
      }),
    ).toThrow();
  });

  it("does not embed credentials in the generated config", () => {
    const serialized = JSON.stringify(buildDishaAgentConfig(baseInput));

    expect(serialized).not.toMatch(/bn-[A-Za-z0-9_-]{10,}/);
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("api_token");
  });
});
