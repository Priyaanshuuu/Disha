import { describe, expect, it } from "vitest";
import { PlanResultSchema } from "./plan";

const successfulPlan = {
  turnId: "turn-1",
  targetId: "el-3",
  confidence: 0.92,
  evidence: "Button named 'Check status' is visible.",
  sayHi: "'Check status' बटन पर क्लिक करूँ?",
  sayEn: "Should I click 'Check status'?",
};

describe("PlanResultSchema", () => {
  it("accepts a verified click target", () => {
    expect(PlanResultSchema.parse(successfulPlan)).toEqual(successfulPlan);
  });

  it("rejects a successful plan without a target", () => {
    const missingTarget: Record<string, unknown> = { ...successfulPlan };
    delete missingTarget.targetId;
    expect(PlanResultSchema.safeParse(missingTarget).success).toBe(false);
  });

  it("rejects a not-found plan that still names a target", () => {
    const result = PlanResultSchema.safeParse({
      ...successfulPlan,
      notFound: true,
    });
    expect(result.success).toBe(false);
  });

  it("accepts an honest not-found plan", () => {
    const plan: Record<string, unknown> = { ...successfulPlan, notFound: true };
    delete plan.targetId;
    expect(PlanResultSchema.parse(plan)).toEqual(plan);
  });

  it("accepts an optional Bengali instruction", () => {
    const plan = {
      ...successfulPlan,
      sayBn: "'Check status' বাটনে ক্লিক করব?",
    };
    expect(PlanResultSchema.parse(plan)).toEqual(plan);
  });
});
