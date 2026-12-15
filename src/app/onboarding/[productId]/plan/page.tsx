import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getWorkspacePlan, requireWorkspaceRole } from "@/lib/server/session";
import { planFromRow, type PlanRow } from "@/lib/domain/plans";
import { dodoEnabled, dodoMode } from "@/lib/server/billing/dodo";
import { PlanCards } from "@/components/billing/plan-cards";
import { AutoRefresh } from "@/components/time";
import { Button } from "@/components/ui/button";
import { StepHeader } from "../../steps";
import { loadOnboardingProduct, showsPlanStep } from "../load";
import { PLAN_COOKIE, parsePlanChoice } from "@/lib/domain/plan-choice";

export const metadata: Metadata = { title: "Choose your plan" };

/** Between the product and its keywords: pick a plan, so keywords, platforms and history search use its limits. */
export default async function PlanStep({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: Promise<{ checkout?: string }> }) {
  const { productId } = await params;
  const { checkout } = await searchParams;
  const product = await loadOnboardingProduct(productId);
  const next = `/onboarding/${product.id}/keywords`;
  const [account, plan] = await Promise.all([getWorkspacePlan(product.workspace_id), showsPlanStep(product.workspace_id, product.id)]);
  if (!plan || account.plan.priceCentsMonthly > 0 || account.internalGrant) redirect(next);

  if (checkout === "done") {
    return (
      <>
        <StepHeader step={2} title="Confirming your payment" description="This takes a few seconds." />
        <AutoRefresh everyMs={3000} />
        <Button asChild variant="secondary"><Link href={next}>Continue</Link></Button>
      </>
    );
  }

  const supabase = await createClient();
  const [{ data: rows }, owner] = await Promise.all([
    supabase.from("plans").select("*").eq("is_public", true).order("sort_order"),
    requireWorkspaceRole(product.workspace_id, "owner").then(() => true, () => false),
  ]);
  const plans = (rows ?? []).map((r) => planFromRow(r as PlanRow)).filter((p) => !p.retired && p.priceCentsMonthly > 0);
  const priced = {
    month: (rows ?? []).filter((r) => r.dodo_product_id).map((r) => r.id as string),
    year: (rows ?? []).filter((r) => r.dodo_yearly_product_id).map((r) => r.id as string),
  };
  const choice = parsePlanChoice((await cookies()).get(PLAN_COOKIE)?.value);
  const highlight = plans.find((p) => p.id === choice?.planId)?.id ?? plans.find((p) => p.maxCompetitorsPerProduct > 0)?.id;
  const blocked = !dodoEnabled() ? "Online payment isn't set up yet."
    : !owner ? "Only the workspace owner can choose the plan."
    : account.billingWorkspaceId !== product.workspace_id ? `Your plan is billed in “${account.billingWorkspaceName ?? "another workspace"}”.`
    : null;

  return (
    <>
      <StepHeader step={2} title="Choose your plan" description="Paid plans check more often, track more keywords and go further back in history." />
      <div className="grid gap-5">
        {checkout === "cancelled" && <p role="status" className="text-[13px] text-muted-foreground">Checkout cancelled. Nothing was charged.</p>}
        <PlanCards plans={plans} priced={priced} workspaceId={product.workspace_id} mode="checkout"
          returnTo={`/onboarding/${product.id}/plan`} highlight={highlight} initialInterval={choice?.interval ?? "month"} disabled={blocked} />
        {!blocked && dodoMode() === "test" && <p className="text-[12px] text-muted-foreground">Test mode: pay with card 4242 4242 4242 4242.</p>}
        <div className="flex justify-end border-t border-foreground/[0.06] pt-4">
          <Button asChild variant="ghost"><Link href={next}>Continue on Free</Link></Button>
        </div>
      </div>
    </>
  );
}
