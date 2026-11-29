import { describe, expect, it } from "vitest";
import { BolnaAgentConfigSchema } from "./bolna-config";

const pagePlanFunction = {
  name: "page_plan",
  description:
    "Use when the caller asks to find, read or operate a control on the current government page.",
  pre_call_message: "एक सेकंड, मैं पेज देख रहा हूँ।",
  parameters: {
    type: "object",
    properties: {
      language: {
        type: "string",
        description: "Plain Bolna language code, such as hi or en.",
      },
      hint: {
        type: "string",
        description: "Short restatement of what the caller wants.",
      },
    },
    required: ["language"],
  },
  key: "custom_task",
  value: {
    method: "POST",
    url: "https://example.invalid/api/page_plan",
    param: {
      language: "%(language)s",
      hint: "%(hint)s",
    },
    headers: { "Content-Type": "application/json" },
  },
};

const validConfig = {
  agent_config: {
    agent_name: "disha-v1",
    agent_welcome_message: "नमस्ते, मैं दिशा हूँ।",
    tasks: [
      {
        task_type: "conversation",
        toolchain: {
          execution: "sequential",
          pipelines: [["transcriber", "llm", "synthesizer"]],
        },
        tools_config: {
          transcriber: {
            provider: "soniox",
            model: "stt-rt-v6",
            language: "hi",
            stream: true,
            endpointing: 450,
            keywords: "आधार, पैन, स्थिति",
          },
          llm_agent: {
            agent_type: "simple_llm_agent",
            agent_flow_type: "streaming",
            llm_config: {
              provider: "openai",
              model: "gpt-5.4-mini",
              temperature: 1,
            },
          },
          synthesizer: {
            provider: "sarvam",
            provider_config: {
              voice: "Aparna (Customer)",
              voice_id: "aparna_hi_customer",
              model: "bulbul:v4-flash",
              language: "hi",
              speed: 1,
            },
            stream: true,
            buffer_size: 150,
          },
          input: { provider: "freeswitch", format: "linear16" },
          output: { provider: "freeswitch", format: "linear16" },
          api_tools: {
            tools: [pagePlanFunction],
            tools_params: { page_plan: pagePlanFunction.value },
          },
        },
        task_config: {
          call_terminate: 300,
          hangup_after_silence: 10,
          number_of_words_for_interruption: 2,
        },
      },
    ],
  },
  agent_prompts: {
    task_1: {
      system_prompt: "Keep every on-screen label exact.",
    },
  },
};

const firstTask = validConfig.agent_config.tasks[0];
if (!firstTask) {
  throw new Error("config fixture must include a task");
}

describe("BolnaAgentConfigSchema", () => {
  it("accepts the live POST /v2/agent shape", () => {
    expect(BolnaAgentConfigSchema.parse(validConfig)).toEqual(validConfig);
  });

  it("rejects a JSON-string tools field, which the live API indexes as objects", () => {
    const result = BolnaAgentConfigSchema.safeParse({
      ...validConfig,
      agent_config: {
        ...validConfig.agent_config,
        tasks: [
          {
            ...firstTask,
            tools_config: {
              ...firstTask.tools_config,
              api_tools: {
                tools: JSON.stringify([pagePlanFunction]),
                tools_params: { page_plan: pagePlanFunction.value },
              },
            },
          },
        ],
      },
    });

    expect(result.success).toBe(false);
  });

  it("rejects a JSON-string tools_params value instead of the execution config", () => {
    const result = BolnaAgentConfigSchema.safeParse({
      ...validConfig,
      agent_config: {
        ...validConfig.agent_config,
        tasks: [
          {
            ...firstTask,
            tools_config: {
              ...firstTask.tools_config,
              api_tools: {
                tools: [pagePlanFunction],
                tools_params: { page_plan: pagePlanFunction },
              },
            },
          },
        ],
      },
    });

    expect(result.success).toBe(false);
  });

  it("rejects BCP-47 language codes in the transcriber", () => {
    const result = BolnaAgentConfigSchema.safeParse({
      ...validConfig,
      agent_config: {
        ...validConfig.agent_config,
        tasks: [
          {
            ...firstTask,
            tools_config: {
              ...firstTask.tools_config,
              transcriber: {
                ...firstTask.tools_config.transcriber,
                language: "hi-IN",
              },
            },
          },
        ],
      },
    });

    expect(result.success).toBe(false);
  });

  it("rejects a Sarvam voice without the required voice display name", () => {
    const providerConfigWithoutVoice: Record<string, unknown> = {
      ...firstTask.tools_config.synthesizer.provider_config,
    };
    delete providerConfigWithoutVoice.voice;

    const result = BolnaAgentConfigSchema.safeParse({
      ...validConfig,
      agent_config: {
        ...validConfig.agent_config,
        tasks: [
          {
            ...firstTask,
            tools_config: {
              ...firstTask.tools_config,
              synthesizer: {
                ...firstTask.tools_config.synthesizer,
                provider_config: providerConfigWithoutVoice,
              },
            },
          },
        ],
      },
    });

    expect(result.success).toBe(false);
  });

  it("requires the custom_task key on page tools", () => {
    const invalidFunction = { ...pagePlanFunction, key: "wrong_key" };

    const result = BolnaAgentConfigSchema.safeParse({
      ...validConfig,
      agent_config: {
        ...validConfig.agent_config,
        tasks: [
          {
            ...firstTask,
            tools_config: {
              ...firstTask.tools_config,
              api_tools: {
                tools: [invalidFunction],
                tools_params: { page_plan: invalidFunction.value },
              },
            },
          },
        ],
      },
    });

    expect(result.success).toBe(false);
  });
});
