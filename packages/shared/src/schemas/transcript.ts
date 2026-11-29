import { z } from "zod";

export const TranscriptTokenSchema = z
  .object({
    token: z.string().min(1),
    language: z.enum(["hi", "en"]),
    script: z.enum(["devanagari", "latin"]),
  })
  .strict();

export const TranscriptFixtureSchema = z
  .object({
    language: z.literal("hi"),
    text: z.string().min(1),
    tokens: z.array(TranscriptTokenSchema),
    expectedLabel: z.string().min(1),
  })
  .strict();

export type TranscriptToken = z.infer<typeof TranscriptTokenSchema>;
export type TranscriptFixture = z.infer<typeof TranscriptFixtureSchema>;
