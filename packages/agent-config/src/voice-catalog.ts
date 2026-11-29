import { z } from "zod";

export const CatalogVoiceSchema = z
  .object({
    name: z.string().min(1),
    voiceId: z.string().min(1),
    model: z.enum(["bulbul:v4-flash", "bulbul:v3"]),
    language: z.enum(["hi", "en"]),
    providerId: z.string().uuid(),
    catalogModelId: z.string().uuid(),
    verifiedAt: z.literal("2026-11-29"),
  })
  .strict();

export type CatalogVoice = z.infer<typeof CatalogVoiceSchema>;

/**
 * Real pair printed by `npm run voice-catalog:bolna` from the account catalog.
 * The API key was supplied locally in gitignored .env.local and was never
 * logged or written into the repository.
 */
export const DEMO_VOICE: CatalogVoice = CatalogVoiceSchema.parse({
  name: "Simran (Customer) [code-mixed]",
  voiceId: "simran_enhi_customer",
  model: "bulbul:v4-flash",
  language: "hi",
  providerId: "9e675bdf-00e5-5bd5-b858-f1b088a48dbd",
  catalogModelId: "95c00ebc-863d-49bc-b050-636771e67671",
  verifiedAt: "2026-11-29",
});
