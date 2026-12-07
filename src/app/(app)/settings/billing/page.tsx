import type { Metadata } from "next";
import { getWorkspacePlan, getWorkspaceUsage, hasRole, requireWorkspace } from "@/lib/server/session";
import { createClient } from "@/lib/supabase/server";
import { formatPrice, mentionUsageLevel, planFromRow, type PlanRow } from "@/lib/domain/plans";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { UpgradeDialog } from "@/components/billing/upgrade-dialog";
import { PortalButton, ReleaseHeldForm } from "./release-form";
import { dodoEnabled, dodoMode } from "@/lib/server/billing/dodo";

export const metadata: Metadata = { title: "Plan & billing" };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function BillingSettings({ searchParams }: { searchParams: Promise<{ checkout?: string; interval?: string; upgrade?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { checkout, interval: asked, upgrade } = await searchParams;
  const supabase = await createClient();
  const account = await getWorkspacePlan(workspace.id);
  const { plan: current, status, internalGrant } = account;
  // One plan per account: a paid plan held by another of the owner's workspaces covers this one.
  const billedElsewhere = account.billingWorkspaceId !== workspace.id && (current.priceCentsMonthly > 0 || !!internalGrant);
  const [usage, { data: rows }, { data: sub }] = await Promise.all([
    getWorkspaceUsage(workspace.id),
    supabase.from("plans").select("*").eq("is_public", true).order("sort_order"),
    supabase.from("subscriptions").select("provider, status, cancel_at_period_end, current_period_start, current_period_end").eq("workspace_id", workspace.id).maybeSingle(),
  ]);
  const online = dodoEnabled();
  const isOwner = workspace.role === "owner";
  const subscribed = sub?.provider === "dodo";
  const onHold = subscribed && sub?.status === "unpaid";
  // A subscription whose period is longer than 45 days is billed yearly.
  const currentInterval = subscribed && sub?.current_period_start && sub.current_period_end
    && new Date(sub.current_period_end as string).getTime() - new Date(sub.current_period_start as string).getTime() > 45 * 86_400_000 ? "year" : "month";
  const plans = (rows ?? []).map((r) => planFromRow(r as PlanRow)).filter((p) => !p.retired);
  const priced = {
    month: (rows ?? []).filter((r) => r.dodo_product_id).map((r) => r.id as string),
    year: (rows ?? []).filter((r) => r.dodo_yearly_product_id).map((r) => r.id as string),
  };
  const higher = plans.filter((p) => p.priceCentsMonthly > current.priceCentsMonthly);
  const next = higher[0];
  const level = usage ? mentionUsageLevel(usage.mentionsConsumed, usage.mentionAllowance) : null;
  const barTone = !level || level.level === "ok" ? "bg-foreground" : level.level === "warning" ? "bg-warning" : "bg-signal";
  const blocked = billedElsewhere ? `Your plan is billed in “${account.billingWorkspaceName ?? "another workspace"}”. Upgrade there.`
    : internalGrant ? "This workspace has an internal testing plan."
    : !online ? "Online payment isn't set up yet."
    : !isOwner ? "Only the workspace owner can change the plan."
    : null;
  const price = current.priceCentsMonthly === 0 ? "Free"
    : currentInterval === "year" && current.priceCentsYearly ? `${formatPrice(current.priceCentsYearly, current.currency)}/year`
    : `${formatPrice(current.priceCentsMonthly, current.currency)}/month`;

  return (
    <>
      {checkout === "done" && <p role="status" className="rounded-md border border-positive/30 px-3 py-2 text-[13px] text-positive">Payment received. Your plan updates in a few seconds.</p>}
      {checkout === "cancelled" && <p role="status" className="rounded-md border px-3 py-2 text-[13px] text-muted-foreground">Checkout cancelled. Nothing was charged.</p>}
      {(status === "past_due" || onHold) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 px-3 py-2 text-[13px]">
          <span>{onHold ? "Your last payment failed. You're on Free limits until it's paid." : "Your last payment failed. Update your payment method to keep your plan."}</span>
          {isOwner && <div className="w-48"><PortalButton workspaceId={workspace.id} label="Update payment method" variant="default" /></div>}
        </div>
      )}
      <Card className="relative overflow-hidden">
        <span className="pointer-events-none absolute -right-24 -top-24 size-64 rounded-full bg-signal/10 blur-3xl" aria-hidden />
        <CardHeader className="relative">
          <CardTitle className="flex flex-wrap items-center gap-2 text-[20px]">
            {current.name} plan
            {!internalGrant && <span className="text-[13px] font-normal text-muted-foreground tabular">{price}</span>}
            {internalGrant && <Badge tone="info">Internal testing</Badge>}
            {!internalGrant && status && status !== "active" && <Badge tone="warning" className="capitalize">{status.replace("_", " ")}</Badge>}
          </CardTitle>
          {usage && (
            <CardDescription>
              {sub?.cancel_at_period_end && sub.current_period_end ? `Ends ${day(sub.current_period_end as string)}.` : `Renews ${day(usage.periodEnd)}.`}
              {usage.sharedWorkspaces > 1 && ` Shared by your ${usage.sharedWorkspaces} workspaces.`}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="relative grid gap-5">
          {usage && (
            <section aria-label="Mentions this month" className="grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                <span className="font-medium">Mentions this month</span>
                <span className="tabular">{usage.mentionsConsumed.toLocaleString("en-US")} of {usage.mentionAllowance.toLocaleString("en-US")}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-foreground/[0.07]" role="progressbar" aria-label="Mentions used"
                aria-valuemin={0} aria-valuemax={usage.mentionAllowance} aria-valuenow={usage.mentionsConsumed}>
                <div className={cn("grow-x h-full rounded-full", barTone)} style={{ width: `${level?.percent ?? 0}%` }} />
              </div>
              {level?.level === "exhausted" && <p className="text-xs text-negative">Limit reached. New mentions are held until {day(usage.periodEnd)}.</p>}
              {usage.mentionsHeld > 0 && hasRole(workspace.role, "admin") && usage.mentionsRemaining > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-xs">
                  <span>{usage.mentionsHeld.toLocaleString("en-US")} held mention{usage.mentionsHeld === 1 ? "" : "s"}</span>
                  <ReleaseHeldForm workspaceId={workspace.id} held={usage.mentionsHeld} remaining={usage.mentionsRemaining} />
                </div>
              )}
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-foreground/[0.06] pt-4 text-[13px]">
                <span className="font-medium">Keywords</span>
                <span className="tabular">{usage.activeKeywords} of {usage.maxKeywords}</span>
              </div>
            </section>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {next && (
              <UpgradeDialog label={`Upgrade to ${next.name}`} currentName={current.name}
                footnote={online && dodoMode() === "test" ? "Test mode: pay with card 4242 4242 4242 4242. Nothing is charged." : "Payments are handled by Dodo Payments. Cancel any time in Manage billing."}
                defaultOpen={!!upgrade && higher.some((p) => p.id === upgrade)}
                plans={higher} priced={priced} workspaceId={workspace.id} mode={subscribed ? "change" : "checkout"}
                highlight={upgrade ?? next.id} initialInterval={asked === "year" ? "year" : currentInterval} disabled={blocked} />
            )}
            {online && isOwner && subscribed && !billedElsewhere && <div className="w-40"><PortalButton workspaceId={workspace.id} /></div>}
          </div>
          {online && dodoMode() === "test" && <p className="text-[12px] text-muted-foreground">Test mode: pay with card 4242 4242 4242 4242.</p>}
        </CardContent>
      </Card>
    </>
  );
}
