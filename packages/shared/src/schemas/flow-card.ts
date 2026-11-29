import { z } from "zod";

export const FlowCardSchema = z
  .object({
    id: z.string().min(1),
    portal: z.string().min(1),
    goal: z.string().min(1),
    languageHints: z.array(z.string()),
    steps: z.array(
      z
        .object({
          intent: z.string().min(1),
          match: z
            .object({
              nameIncludes: z.array(z.string()).optional(),
              role: z.string().optional(),
              nearText: z.string().optional(),
            })
            .strict(),
          selectorHints: z.array(z.string()),
          expectedNextSignature: z.string().optional(),
          sensitive: z.boolean(),
          say: z
            .object({
              "hi-IN": z.string().min(1),
              "en-IN": z.string().min(1),
            })
            .strict(),
        })
        .strict(),
    ),
    sourceUrls: z.array(z.string().min(1)),
    crawledAt: z.string().min(1),
    approvedBy: z.string().min(1),
    approvedAt: z.string().min(1),
  })
  .strict();

export type FlowCard = z.infer<typeof FlowCardSchema>;
