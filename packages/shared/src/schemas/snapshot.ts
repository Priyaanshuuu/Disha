import { z } from "zod";

export const ElementCandidateSchema = z
  .object({
    id: z.string().min(1),
    role: z.string().min(1),
    name: z.string(),
    selector: z.string().min(1),
    frame: z.string().optional(),
    visible: z.boolean(),
    bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    interactive: z.boolean(),
    sensitive: z.boolean(),
    region: z.enum(["main", "nav", "footer", "aside", "dialog", "other"]).optional(),
  })
  .strict();

export const SnapshotSchema = z
  .object({
    url: z.string().min(1),
    title: z.string(),
    ts: z.number().int().nonnegative(),
    signature: z.string().min(1),
    candidates: z.array(ElementCandidateSchema),
    text: z.string(),
    truncated: z.boolean(),
  })
  .strict();

export type ElementCandidate = z.infer<typeof ElementCandidateSchema>;
export type Snapshot = z.infer<typeof SnapshotSchema>;

export const MAX_SNAPSHOT_BYTES = 24 * 1024;
