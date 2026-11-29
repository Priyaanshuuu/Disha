import { z } from "zod";
import {
  BolnaAgentConfigSchema,
  getTtsModel,
  type BolnaAgentConfig,
} from "@disha/shared";
import {
  ToolApiOriginSchema,
  buildPageToolset,
  PageToolLanguageSchema,
} from "./page-tools";
import { buildSystemPrompt } from "./system-prompt";

export const AGENT_NAME = "disha-v1";
export const BOLNA_CREATE_AGENT_ENDPOINT = "https://api.bolna.ai/v2/agent";

export const VoiceSelectionSchema = z
  .object({
    name: z.string().min(1),
    voiceId: z.string().min(1),
  })
  .strict();

export const AgentConfigInputSchema = z
  .object({
    language: PageToolLanguageSchema,
    voice: VoiceSelectionSchema,
    apiOrigin: ToolApiOriginSchema,
    endpointingMs: z.number().int().min(100).max(1000).optional(),
    maxTokens: z.number().int().positive().default(150),
    welcomeMessage: z.string().min(1).optional(),
  })
  .strict();

export type DishaAgentConfigInput = z.input<typeof AgentConfigInputSchema>;
export type VoiceSelection = z.infer<typeof VoiceSelectionSchema>;

const welcomeMessages = {
  hi: "नमस्ते, मैं दिशा हूँ। आप किस सरकारी पेज पर हैं?",
  en: "Hello, I am Disha. Which government page are you on?",
} as const;

const domainKeywords = [
  "आधार",
  "पैन",
  "जन्म तिथि",
  "Aadhaar",
  "PAN",
  "date of birth",
  "status",
  "certificate",
].join(",");

const transcriberContext =
  "Disha helps users navigate Indian government service pages using a redacted live page snapshot.";

/**
 * Produces the documented POST /v2/agent body. The caller must supply a
 * current voice catalog pair; this generator never invents a voice ID and
 * never reads or embeds a Bolna API key.
 */
export function buildDishaAgentConfig(
  input: DishaAgentConfigInput,
): BolnaAgentConfig {
  const parsed = AgentConfigInputSchema.parse(input);
  const ttsModel = getTtsModel(parsed.language);
  if (!ttsModel) {
    throw new Error(`No supported Bulbul TTS model for language: ${parsed.language}`);
  }

  const endpointingMs =
    parsed.endpointingMs ?? (parsed.language === "hi" ? 450 : 300);
  const apiOrigin = parsed.apiOrigin.replace(/\/+$/, "");

  return BolnaAgentConfigSchema.parse({
    agent_config: {
      agent_name: AGENT_NAME,
      agent_welcome_message:
        parsed.welcomeMessage ?? welcomeMessages[parsed.language],
      tasks: [
        {
          task_type: "conversation",
          toolchain: {
            execution: "sequential",
            pipelines: [["transcriber", "llm", "synthesizer"]],
          },
          tools_config: {
            llm_agent: {
              agent_type: "simple_llm_agent",
              agent_flow_type: "streaming",
              llm_config: {
                provider: "openai",
                model: "gpt-5.4-mini",
                max_tokens: parsed.maxTokens,
                temperature: 1,
              },
            },
            synthesizer: {
              provider: "sarvam",
              provider_config: {
                voice: parsed.voice.name,
                voice_id: parsed.voice.voiceId,
                model: ttsModel,
                language: parsed.language,
                speed: 1,
              },
              stream: true,
              buffer_size: 150,
              audio_format: "wav",
            },
            transcriber: {
              provider: "soniox",
              model: "stt-rt-v6",
              language: parsed.language,
              stream: true,
              endpointing: endpointingMs,
              keywords: domainKeywords,
              context: transcriberContext,
              encoding: "linear16",
              sampling_rate: 16000,
            },
            input: { provider: "freeswitch", format: "linear16" },
            output: { provider: "freeswitch", format: "linear16" },
            api_tools: buildPageToolset({
              apiOrigin,
              language: parsed.language,
            }),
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
        system_prompt: buildSystemPrompt(parsed.language),
      },
    },
  });
}
