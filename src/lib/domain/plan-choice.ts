// The plan a visitor picked on the pricing page, kept in a cookie through sign-up so onboarding can offer it.

export const PLAN_COOKIE = "hx_plan";

export interface PlanChoice { planId: string; interval: "month" | "year" }

export function parsePlanChoice(value: string | undefined | null): PlanChoice | null {
  const m = /^([a-z0-9_-]{1,40})\.(month|year)$/.exec(value ?? "");
  return m ? { planId: m[1]!, interval: m[2] as PlanChoice["interval"] } : null;
}

export const formatPlanChoice = (c: PlanChoice) => `${c.planId}.${c.interval}`;
