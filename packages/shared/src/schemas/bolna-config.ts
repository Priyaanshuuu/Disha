import { z } from "zod";

const plainLanguageCode = z.string().regex(/^[a-z]{2,3}$/);

const FunctionParameterSchema = z
  .object({
    type: z.enum(["string", "integer", "number", "boolean"]),
    description: z.string().min(1),
  })
  .strict();

const CustomFunctionValueSchema = z
  .object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    url: z.string().min(1),
    param: z.record(z.string(), z.string()),
    api_token: z.string().optional(),
    headers: z.record(z.string(), z.string()).optional(),
    pre_call_webhook_param: z.record(z.string(), z.unknown()).optional(),
    pre_call_webhook_url: z.string().min(1).optional(),
  })
  .strict();

const CustomFunctionSchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9_]*$/),
    description: z.string().min(1),
    pre_call_message: z.string().min(1).optional(),
    parameters: z
      .object({
        type: z.literal("object"),
        properties: z.record(z.string(), FunctionParameterSchema),
        required: z.array(z.string()),
      })
      .strict(),
    key: z.literal("custom_task"),
    value: CustomFunctionValueSchema,
  })
  .strict();

/**
 * Bolna's OpenAPI schema declares `tools` as an array. The prose note saying
 * "JSON string" is stale: an authenticated POST /v2/agent with a string
 * returned HTTP 400 `string indices must be integers`. `tools_params` is a
 * name-keyed map of execution configs, not a second copy of the definitions.
 */
const ApiToolsSchema = z
  .object({
    tools: z.array(CustomFunctionSchema).min(1),
    tools_params: z.record(z.string(), CustomFunctionValueSchema),
  })
  .strict();

const TranscriberSchema = z
  .object({
    provider: z.enum(["soniox", "sarvam", "deepgram", "gemini"]),
    model: z.string().min(1),
    language: plainLanguageCode,
    stream: z.literal(true),
    endpointing: z.number().int().min(100).max(1000),
    keywords: z.string().optional(),
    context: z.string().optional(),
    vad_threshold: z.number().min(0).max(1).optional(),
    vad_prefix_padding_ms: z.number().int().nonnegative().optional(),
    sampling_rate: z.union([z.literal(8000), z.literal(16000)]).optional(),
    encoding: z.enum(["linear16", "mulaw"]).optional(),
  })
  .strict();

const SynthesizerSchema = z
  .object({
    provider: z.literal("sarvam"),
    provider_config: z
      .object({
        voice: z.string().min(1),
        voice_id: z.string().min(1),
        model: z.enum(["bulbul:v4-flash", "bulbul:v3"]),
        language: plainLanguageCode,
        speed: z.number().min(0.5).max(2.0),
      })
      .strict(),
    stream: z.literal(true),
    buffer_size: z.number().int().positive().optional(),
    audio_format: z.literal("wav").optional(),
  })
  .strict();

const LlmAgentSchema = z
  .object({
    agent_type: z.literal("simple_llm_agent"),
    agent_flow_type: z.literal("streaming"),
    llm_config: z
      .object({
        provider: z.string().min(1),
        model: z.string().min(1),
        max_tokens: z.number().int().positive().optional(),
        temperature: z.number().optional(),
      })
      .strict(),
  })
  .strict();

const InputOutputSchema = z
  .object({
    provider: z.enum([
      "freeswitch",
      "twilio",
      "plivo",
      "exotel",
      "vobiz",
      "trunk",
      "sip-trunk",
    ]),
    format: z.enum(["wav", "linear16", "ulaw"]),
  })
  .strict();

const TaskConfigSchema = z
  .object({
    call_terminate: z.number().int().positive().optional(),
    hangup_after_silence: z.number().int().nonnegative().optional(),
    number_of_words_for_interruption: z.number().int().nonnegative().optional(),
  })
  .strict();

const ConversationTaskSchema = z
  .object({
    task_type: z.literal("conversation"),
    toolchain: z
      .object({
        execution: z.literal("sequential"),
        pipelines: z
          .array(
            z.array(z.enum(["transcriber", "llm", "synthesizer"])).min(1),
          )
          .min(1),
      })
      .strict(),
    tools_config: z
      .object({
        llm_agent: LlmAgentSchema,
        synthesizer: SynthesizerSchema,
        transcriber: TranscriberSchema,
        input: InputOutputSchema,
        output: InputOutputSchema,
        api_tools: ApiToolsSchema,
      })
      .strict(),
    task_config: TaskConfigSchema.optional(),
  })
  .strict();

/**
 * POST /v2/agent request shape documented by Bolna on 29 Nov 2026.
 * Exact voice IDs remain catalog-dependent and are resolved in Step 3.
 */
export const BolnaAgentConfigSchema = z
  .object({
    agent_config: z
      .object({
        agent_name: z.literal("disha-v1"),
        agent_welcome_message: z.string().min(1),
        tasks: z.array(ConversationTaskSchema).min(1),
      })
      .strict(),
    agent_prompts: z
      .object({
        task_1: z
          .object({
            system_prompt: z.string().min(1),
          })
          .strict(),
      })
      .strict(),
  })
  .strict();

export type BolnaAgentConfig = z.infer<typeof BolnaAgentConfigSchema>;
export type CustomFunction = z.infer<typeof CustomFunctionSchema>;
export type CustomFunctionValue = z.infer<typeof CustomFunctionValueSchema>;
