import { NextResponse, type NextRequest } from "next/server";
import { PLAN_COOKIE, formatPlanChoice, parsePlanChoice } from "@/lib/domain/plan-choice";

/** "Choose Pro" on the pricing page: remember the plan through sign-up, then sign up. Onboarding offers it at the plan step. */
export function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const choice = parsePlanChoice(`${q.get("plan") ?? ""}.${q.get("interval") ?? "month"}`);
  const res = NextResponse.redirect(new URL("/signup", request.url));
  if (choice) res.cookies.set(PLAN_COOKIE, formatPlanChoice(choice), { path: "/", maxAge: 7 * 86_400, sameSite: "lax", httpOnly: true, secure: request.nextUrl.protocol === "https:" });
  return res;
}
