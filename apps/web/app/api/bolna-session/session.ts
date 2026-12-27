import { z } from "zod";

export const BOLNA_SESSION_ENDPOINT = "https://api.bolna.ai/web-call/session";
export const BOLNA_API_KEY_ENV = "BOLNA_API_KEY";
export const BOLNA_AGENT_ID_ENV = "BOLNA_AGENT_ID";
export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
} as const;

export const DishaSessionIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^disha-[A-Za-z0-9_-]+$/, "Expected a Disha session id");

export const BolnaMintRequestSchema = z
  .object({
    user_data: z
      .object({
        disha_session_id: DishaSessionIdSchema,
        agent_language: z.enum(["hi", "en", "bn"]).optional(),
        // The panel supplies the active page so call-time crawl hints can be
        // resolved before the hosted agent starts speaking.
        page_url: z.string().url().max(2048).optional(),
        page_title: z.string().max(500).optional(),
      })
      .passthrough(),
  })
  .strict();

export const BolnaIceServerSchema = z
  .object({
    urls: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
    username: z.string().optional(),
    credential: z.string().optional(),
  })
  .passthrough();

export const BolnaSessionSchema = z
  .object({
    run_id: z.string().min(1),
    agent_id: z.string().min(1),
    sip_username: z.string().min(1),
    sip_password: z.string().min(1),
    sip_domain: z.string().min(1),
    wss_url: z.string().url(),
    sip_register: z.boolean(),
    expires_in: z.number().int().positive().max(120),
    ice_servers: z.array(BolnaIceServerSchema),
  })
  .strict();

export type BolnaMintRequest = z.infer<typeof BolnaMintRequestSchema>;
export type BolnaSession = z.infer<typeof BolnaSessionSchema>;
