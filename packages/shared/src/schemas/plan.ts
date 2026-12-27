import { z } from "zod";

export const PlanResultSchema = z
  .object({
    turnId: z.string().min(1),
    targetId: z.string().min(1).optional(),
    action: z.enum(["click", "fill", "select", "navigate", "submit", "none"]).optional(),
    confidence: z.number().min(0).max(1),
    evidence: z.string().min(1),
    sayHi: z.string().min(1),
    sayEn: z.string().min(1),
    sayBn: z.string().min(1).optional(),
    notFound: z.boolean().optional(),
  })
  .strict()
  .refine((plan) => plan.notFound === true || Boolean(plan.targetId), {
    message: "a successful plan must contain a targetId",
  })
  .refine((plan) => !(plan.notFound === true && plan.targetId), {
    message: "a notFound plan must not contain a targetId",
  });

export type PlanResult = z.infer<typeof PlanResultSchema>;
