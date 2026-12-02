import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getWorkspacePlan, getWorkspaceUsage, hasRole, requireWorkspace } from "@/lib/server/session";
import { formatPrice, intervalPrice, mentionUsageLevel, planFromRow, type PlanRow } from "@/lib/domain/plans";
import { formatInterval } from "@/lib/sources/adaptive";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { formatCount } from "@/lib/format";
import { ChangePlanButton, CheckoutButton, PortalButton, ReleaseHeldForm } from "./release-form";
import { dodoEnabled, dodoMode } from "@/lib/server/billing/dodo";

export const metadata: Metadata = { title: "Plan & billing" };

const FEATURE_LABELS: Record<string, string> = {
  weekly_reports: "Weekly reports",
  daily_reports: "Daily summaries",
  feedback_intelligence: "Feedback intelligence",
  advanced_analytics: "Advanced analytics",
  advanced_integrations: "Advanced integrations",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function BillingSettings({ searchParams }: { searchParams: Promise<{ checkout?: string; interval?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { checkout, interval: asked } = await searchParams;
  const supabase = await createClient();
  const account = await getWorkspacePlan(workspace.id);
  const { plan: current, status, internalGrant } = account;
  // One plan per account: a paid plan held by another of the owner's workspaces covers this one.
  const billedElsewhere = account.billingWorkspaceId !== workspace.id && (current.priceCentsMonthly > 0 || !!internalGrant);
  const [usage, { data: rows }, { data: sub }, { data: aiUsage }] = await Promise.all([
    getWorkspaceUsage(workspace.id),
    supabase.from("plans").select("*").eq("is_public", true).order("sort_order"),
    supabase.from("subscriptions").select("provider, provider_customer_id, status, cancel_at_period_end, current_period_start, current_period_end").eq("workspace_id", workspace.id).maybeSingle(),
    supabase.rpc("workspace_ai_usage", { p_workspace_id: workspace.id }),
  ]);
  const ai = aiUsage as { used: number; allowance: number } | null;
  const online = dodoEnabled();
  const isOwner = workspace.role === "owner";
  const subscribed = sub?.provider === "dodo";
  const onHold = subscribed && sub?.status === "unpaid";
  // A subscription whose period is longer than 45 days is billed yearly.
  const currentInterval = subscribed && sub?.current_period_start && sub.current_period_end
    && new Date(sub.current_period_end as string).getTime() - new Date(sub.current_period_start as string).getTime() > 45 * 86_400_000 ? "year" : "month";
  const interval = asked === "year" || asked === "month" ? asked : currentInterval;
  const priced = new Set((rows ?? []).filter((r) => (interval === "year" ? r.dodo_yearly_product_id : r.dodo_product_id)).map((r) => r.id as string));
  const plans = (rows ?? []).map((r) => planFromRow(r as PlanRow)).filter((p) => !p.retired);
  const level = usage ? mentionUsageLevel(usage.mentionsConsumed, usage.mentionAllowance) : null;
  const barTone = !level || level.level === "ok" ? "bg-foreground" : level.level === "warning" ? "bg-warning" : "bg-signal";

  return (
    <>
      {checkout === "done" && <p role="status" className="rounded-md border border-positive/30 px-3 py-2 text-[13px] text-positive">Thanks. Your plan updates as soon as Dodo Payments confirms the payment (usually a few seconds); refresh if it hasn&apos;t yet.</p>}
      {checkout === "cancelled" && <p role="status" className="rounded-md border px-3 py-2 text-[13px] text-muted-foreground">Checkout cancelled; nothing was charged.</p>}
      {(status === "past_due" || onHold) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 px-3 py-2 text-[13px]">
          <span>{onHold
            ? "Your last payment failed, so the workspace is on Free limits until it's paid. Update your payment method to get your plan back."
            : "Your last payment failed. It will be retried; update your payment method to keep your plan."}</span>
          {isOwner && <div className="w-40"><PortalButton workspaceId={workspace.id} label="Update payment method" variant="default" /></div>}
        </div>
      )}
      <Card className="relative overflow-hidden">
        <span className="pointer-events-none absolute -right-24 -top-24 size-64 rounded-full bg-signal/10 blur-3xl" aria-hidden />
        <CardHeader className="relative">
          <CardTitle className="flex flex-wrap items-center gap-2 text-[20px]">
            Current plan: {current.name}
            {internalGrant ? (
              <Badge tone="info">Internal testing entitlement — not a paid subscription</Badge>
            ) : (
              <span className="text-[13px] font-normal text-muted-foreground tabular">
                {current.priceCentsMonthly === 0 ? "$0/month" : currentInterval === "year" && current.priceCentsYearly
                  ? `${formatPrice(current.priceCentsYearly, current.currency)}/year`
                  : `${formatPrice(current.priceCentsMonthly, current.currency)}/month`}
              </span>
            )}
            {!internalGrant && status && status !== "active" && <Badge tone="warning" className="capitalize">{status.replace("_", " ")}</Badge>}
            {current.retired && <Badge tone="warning">Retired plan</Badge>}
          </CardTitle>
          <CardDescription>
            {usage ? `Billing period ${day(usage.periodStart)} – ${day(usage.periodEnd)} (renews ${day(usage.periodEnd)}).` : "Usage is unavailable right now."}
            {" "}{usage && usage.sharedWorkspaces > 1
              ? `Your plan is shared by your ${usage.sharedWorkspaces} workspaces: products, keywords and mentions below are totals across all of them.`
              : "Products, keywords and mentions are totals across all the workspaces you own."}
            {billedElsewhere && ` This plan is billed in your workspace “${account.billingWorkspaceName ?? "another workspace"}”; change or cancel it there.`}
            {internalGrant && ` This workspace has ${current.name} limits for internal testing${internalGrant.expires_at ? ` until ${day(internalGrant.expires_at)}` : ""}; nothing is billed.`}
          </CardDescription>
        </CardHeader>
        {usage && (
          <CardContent className="relative grid gap-5">
            <section aria-label="Mention allowance" className="grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                <span className="font-medium">Mentions this period</span>
                <span className="tabular">
                  {usage.mentionsConsumed.toLocaleString("en-US")} of {usage.mentionAllowance.toLocaleString("en-US")} used ·{" "}
                  <span className="font-medium">{usage.mentionsRemaining.toLocaleString("en-US")} remaining</span>
                </span>
              </div>
              <div
                className="h-2.5 overflow-hidden rounded-full bg-foreground/[0.07]"
                role="progressbar"
                aria-label="Mentions used"
                aria-valuemin={0}
                aria-valuemax={usage.mentionAllowance}
                aria-valuenow={usage.mentionsConsumed}
              >
                <div className={cn("grow-x h-full rounded-full", barTone)} style={{ width: `${level?.percent ?? 0}%` }} />
              </div>
              {level?.level === "warning" && <p className="text-xs text-warning">{level.percent}% used. You&apos;ll be warned again at 90%.</p>}
              {level?.level === "critical" && (
                <p className="text-xs text-negative">{level.percent}% used. At 100%, new mentions are held until the allowance renews.</p>
              )}
              {level?.level === "exhausted" && (
                <p className="text-xs text-negative">
                  Allowance used up{usage.exhaustedAt ? ` on ${day(usage.exhaustedAt)}` : ""}. New mentions are held — not shown, not counted,
                  not discarded — and paid platforms are paused until {day(usage.periodEnd)}. Existing mentions stay available. No overage is charged
                  and your plan is never upgraded automatically.
                </p>
              )}
              {usage.mentionsHeld > 0 && (
                <div className="grid gap-2 rounded-md border p-3 text-xs">
                  <p>
                    {usage.mentionsHeld.toLocaleString("en-US")} mention{usage.mentionsHeld === 1 ? " is" : "s are"} held from this period
                    {usage.mentionsNotHeld > 0 ? ` (and ${usage.mentionsNotHeld.toLocaleString("en-US")} more were found beyond the 1,000 that can be held; only the count is kept)` : ""}.
                    Held mentions are kept for 30 days after the period ends and are delivered only when you choose, counting toward the current allowance.
                  </p>
                  {hasRole(workspace.role, "admin") && usage.mentionsRemaining > 0 && (
                    <ReleaseHeldForm workspaceId={workspace.id} held={usage.mentionsHeld} remaining={usage.mentionsRemaining} />
                  )}
                </div>
              )}
              <details className="text-xs text-muted-foreground">
                <summary className="w-fit cursor-pointer hover:text-foreground">What counts as a mention</summary>
                <p className="mt-1.5 max-w-[80ch]">Counted: each new, unique mention that matches your keywords (rule-based relevance) or that your team marks relevant. Not counted:
                duplicates, reposts of a stored mention, items seen again, “Needs review” and excluded items, empty searches and failed requests.
                Marking a counted mention “Not relevant” returns it to this period&apos;s allowance.</p>
              </details>
            </section>
            {ai && Number(ai.allowance) > 0 && (
              <section aria-label="AI allowance" className="grid gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                  <span className="font-medium">AI this period</span>
                  <span className="tabular">{formatCount(Number(ai.used))} of {formatCount(Number(ai.allowance))} tokens used</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-foreground/[0.07]" role="progressbar" aria-label="AI tokens used"
                  aria-valuemin={0} aria-valuemax={Number(ai.allowance)} aria-valuenow={Number(ai.used)}>
                  <div className="grow-x h-full rounded-full bg-foreground/60" style={{ width: `${Math.min(100, (Number(ai.used) / Number(ai.allowance)) * 100)}%` }} />
                </div>
                {Number(ai.used) >= Number(ai.allowance) && (
                  <p className="text-xs text-negative">AI allowance used up: new mentions wait to be sorted until it renews{usage ? ` on ${day(usage.periodEnd)}` : ""}.</p>
                )}
              </section>
            )}
            <section aria-label="Keyword allowance" className="flex flex-wrap items-baseline justify-between gap-2 border-t border-foreground/[0.06] pt-4 text-[13px]">
              <span className="font-medium">Active keywords</span>
              <span className="tabular">{usage.activeKeywords} of {usage.maxKeywords}</span>
              {usage.activeKeywords > usage.maxKeywords && (
                <p className="w-full text-xs text-warning">
                  More keywords are active than your plan includes; the extra ones are paused (kept, not searched) until you turn some off or change plan.
                </p>
              )}
            </section>
          </CardContent>
        )}
      </Card>

      <nav aria-label="Billing interval" className="flex flex-wrap items-center gap-3 text-[13px]">
        <div className="inline-flex rounded-full border p-0.5">
          {(["month", "year"] as const).map((i) => (
            <Link key={i} href={`?interval=${i}`} scroll={false} aria-current={interval === i ? "page" : undefined}
              className="rounded-full px-3.5 py-1 text-muted-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background">
              {i === "month" ? "Monthly" : "Yearly"}
            </Link>
          ))}
        </div>
        {(() => {
          const best = Math.max(0, ...plans.map((p) => intervalPrice(p, "year").saveCents));
          return best > 0 ? <span className={interval === "year" ? "text-signal" : "text-muted-foreground"}>Save up to {formatPrice(best, current.currency)} a year with yearly billing</span> : null;
        })()}
      </nav>

      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {plans.map((p, idx) => {
          const isCurrent = p.id === current.id && (p.priceCentsMonthly === 0 || !subscribed || interval === currentInterval);
          const price = intervalPrice(p, interval);
          const rank = (x: typeof p) => x.priceCentsMonthly;
          return (
            <Card key={p.id} className={cn("lift rise relative flex flex-col overflow-hidden p-5", isCurrent && "border-signal/40 shadow-[0_0_0_1px_color-mix(in_oklab,var(--signal)_35%,transparent),0_20px_50px_-30px_color-mix(in_oklab,var(--signal)_70%,transparent)]")}
              style={{ ["--d" as string]: `${120 + idx * 60}ms` }} aria-label={`${p.name} plan`}>
              {isCurrent && <span className="pointer-events-none absolute -right-16 -top-16 size-40 rounded-full bg-signal/15 blur-3xl" aria-hidden />}
              <div className="relative flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-medium">{p.name}</h3>
                {isCurrent && <Badge tone="negative">Current</Badge>}
              </div>
              <p className="relative mt-3 flex items-baseline gap-1">
                <span className="text-[36px] font-semibold leading-none tracking-[-0.04em] tabular-nums">{p.priceCentsMonthly === 0 ? "$0" : formatPrice(price.perMonthCents, p.currency)}</span>
                <span className="text-[13px] text-muted-foreground">/month</span>
              </p>
              {p.priceCentsMonthly > 0 && (
                <p className="relative mt-1 text-[12px] text-muted-foreground">
                  {interval === "year" && p.priceCentsYearly
                    ? <>{formatPrice(p.priceCentsYearly, p.currency)} billed yearly · <span className="text-signal">save {formatPrice(price.saveCents, p.currency)}</span></>
                    : "Billed monthly"}
                </p>
              )}
              {p.description && <p className="relative mt-2 text-[12px] text-muted-foreground">{p.description}</p>}
              <div className="relative mt-4 grid grid-cols-2 gap-2">
                <span className="grid rounded-xl bg-foreground/[0.04] p-2.5">
                  <span className="text-[18px] font-semibold leading-none tabular-nums">{p.monthlyMentionLimit.toLocaleString("en-US")}</span>
                  <span className="mt-1 text-[11px] text-muted-foreground">mentions / month</span>
                </span>
                <span className="grid rounded-xl bg-foreground/[0.04] p-2.5">
                  <span className="text-[18px] font-semibold leading-none tabular-nums">{p.maxKeywords}</span>
                  <span className="mt-1 text-[11px] text-muted-foreground">keyword{p.maxKeywords === 1 ? "" : "s"}</span>
                </span>
              </div>
              <ul className="relative mt-4 grid gap-2 text-[13px]">
                <li className="sr-only">{p.maxKeywords} keyword{p.maxKeywords === 1 ? "" : "s"} · {p.monthlyMentionLimit.toLocaleString("en-US")} mentions / month</li>
                {[
                  `${p.maxProducts} product${p.maxProducts === 1 ? "" : "s"}`,
                  p.maxCompetitorsPerProduct > 0 ? `Up to ${p.maxCompetitorsPerProduct} competitor${p.maxCompetitorsPerProduct === 1 ? "" : "s"}` : "No competitor tracking",
                  p.monitoringIntervalMinutes <= 60 ? "Checked as often as hourly" : `Checked at most every ${formatInterval(p.monitoringIntervalMinutes)}`,
                  p.priceCentsMonthly > 0 ? "All supported platforms" : "Free sources only",
                  `${p.historyDays} days of history`,
                  ...Object.entries(FEATURE_LABELS).filter(([k]) => p.features[k]).map(([, label]) => label),
                ].map((x) => (
                  <li key={x} className="flex items-start gap-2 text-foreground/85">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-positive" aria-hidden />{x}
                  </li>
                ))}
              </ul>
              <div className="relative mt-auto pt-5">
                {isCurrent ? (
                  <Button variant="secondary" disabled className="w-full">Current plan</Button>
                ) : billedElsewhere ? (
                  <Button disabled className="w-full" title={`Change your plan in “${account.billingWorkspaceName ?? "your billing workspace"}”`}>
                    Change in {account.billingWorkspaceName ?? "billing workspace"}
                  </Button>
                ) : !online || !isOwner || internalGrant ? (
                  <Button disabled className="w-full" aria-describedby="checkout-note">
                    {rank(p) > rank(current) ? "Upgrade" : "Change plan"}
                  </Button>
                ) : subscribed ? (
                  p.priceCentsMonthly === 0 ? <PortalButton workspaceId={workspace.id} label="Cancel subscription" />
                  : rank(p) < rank(current) || (p.id === current.id && interval === "month")
                    ? <Button variant="secondary" disabled className="w-full" title="To go smaller, cancel your subscription and choose this plan when it ends">{p.id === current.id ? "You're billed yearly" : "Smaller than your plan"}</Button>
                  : priced.has(p.id) ? <ChangePlanButton workspaceId={workspace.id} planId={p.id} interval={interval}
                      label={p.id === current.id ? "Switch to yearly" : `Upgrade to ${p.name}`} />
                  : <Button disabled className="w-full" aria-describedby="checkout-note">Not available yet</Button>
                ) : p.priceCentsMonthly > 0 && priced.has(p.id) ? (
                  <CheckoutButton workspaceId={workspace.id} planId={p.id} interval={interval} label={`Upgrade to ${p.name}`} />
                ) : (
                  <Button disabled className="w-full" aria-describedby="checkout-note">{p.priceCentsMonthly === 0 ? "Included" : "Not available yet"}</Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      {online && isOwner && subscribed && !billedElsewhere && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="text-muted-foreground">
            {sub?.cancel_at_period_end && sub.current_period_end ? `Your subscription ends on ${day(sub.current_period_end as string)}; you keep your plan until then. ` : ""}
            Invoices, payment method and cancellation are in the Dodo Payments billing portal.
          </span>
          <div className="w-44"><PortalButton workspaceId={workspace.id} /></div>
        </div>
      )}
      <p id="checkout-note" className="px-1 text-[12px] text-muted-foreground/80">
        {!online
          ? "Online payment isn't set up on this server yet, so plans can't be purchased or changed in the app. "
          : !isOwner ? "Only the workspace owner can change the plan. "
          : dodoMode() === "test" ? "Payments are in Dodo Payments test mode: use a test card (4242 4242 4242 4242); nothing is charged. " : ""}
        Payments are handled by Dodo Payments, our merchant of record, which also handles sales tax and VAT; Heardex never
        sees card details. Prices are in USD, billed monthly or yearly; mention allowances renew every month either way. Changing plan or
        billing interval applies at once, and you pay or are credited the difference for the rest of the period.
      </p>
    </>
  );
}
