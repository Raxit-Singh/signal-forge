import { NextResponse, type NextRequest } from "next/server";
import { PLAN_COOKIE, formatPlanChoice, parsePlanChoice } from "@/lib/domain/plan-choice";

/** "Choose Pro" on the pricing page: remember the plan through sign-up, then sign up. Onboarding offers it at the plan step. */
export function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const choice = parsePlanChoice(`${q.get("plan") ?? ""}.${q.get("interval") ?? "month"}`);
  const to = new URL("/signup", request.url);
  const ref = q.get("ref"); // where the visit came from (src/components/traffic.tsx)
  if (ref) to.searchParams.set("ref", ref.slice(0, 60));
  const res = NextResponse.redirect(to);
  if (choice) res.cookies.set(PLAN_COOKIE, formatPlanChoice(choice), { path: "/", maxAge: 7 * 86_400, sameSite: "lax", httpOnly: true, secure: request.nextUrl.protocol === "https:" });
  return res;
}
