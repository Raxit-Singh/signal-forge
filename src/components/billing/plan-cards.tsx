"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatPrice, intervalPrice, type BillingInterval, type Plan } from "@/lib/domain/plans";
import { ChangePlanButton, CheckoutButton } from "@/app/(app)/settings/billing/release-form";

const n = (v: number) => v.toLocaleString("en-US");

/** What a plan adds beyond its two headline numbers, in short words. */
function lines(p: Plan) {
  return [
    `${p.maxProducts} product${p.maxProducts === 1 ? "" : "s"}`,
    p.maxCompetitorsPerProduct > 0 ? `${p.maxCompetitorsPerProduct} competitor${p.maxCompetitorsPerProduct === 1 ? "" : "s"} per product` : null,
    `${n(p.historyDays)} days of history`,
    "Every platform",
    p.monitoringIntervalMinutes <= 60 ? "Checked as often as hourly" : null,
  ].filter((l): l is string => Boolean(l));
}

/**
 * Paid plans side by side with a monthly/yearly switch and one button each.
 * "checkout" starts a new subscription; "change" moves an existing one.
 */
export function PlanCards({ plans, priced, workspaceId, mode, returnTo, highlight, initialInterval = "month", disabled, header }: {
  plans: Plan[];
  priced: { month: string[]; year: string[] };
  workspaceId: string;
  mode: "checkout" | "change";
  returnTo?: string;
  highlight?: string;
  initialInterval?: BillingInterval;
  /** Why buying isn't possible here (no online payment, not the owner); buttons are disabled. */
  disabled?: string | null;
  /** Shown left of the monthly/yearly switch. */
  header?: React.ReactNode;
}) {
  const [interval, setInterval] = useState<BillingInterval>(initialInterval);
  const hasYearly = plans.some((p) => p.priceCentsYearly && priced.year.includes(p.id));
  const best = Math.max(0, ...plans.map((p) => intervalPrice(p, "year").saveCents));

  return (
    <div className="grid gap-6">
      {(header || hasYearly) && (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">{header}</div>
          {hasYearly && (
            <div className="grid justify-items-start gap-1.5 sm:justify-items-end">
              <div className="inline-flex rounded-full border bg-foreground/[0.03] p-1" role="group" aria-label="Billing">
                {(["month", "year"] as const).map((i) => (
                  <button key={i} type="button" aria-pressed={interval === i} onClick={() => setInterval(i)}
                    className="rounded-full px-4 py-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground aria-[pressed=true]:bg-foreground aria-[pressed=true]:text-background">
                    {i === "month" ? "Monthly" : "Yearly"}
                  </button>
                ))}
              </div>
              {best > 0 && <span className={cn("text-[12px]", interval === "year" ? "text-signal" : "text-muted-foreground")}>Save up to {formatPrice(best, plans[0]!.currency)} a year</span>}
            </div>
          )}
        </div>
      )}
      <ul className={cn("grid gap-4", plans.length > 2 ? "md:grid-cols-3" : plans.length === 2 ? "sm:grid-cols-2" : "")}>
        {plans.map((p) => {
          const price = intervalPrice(p, interval);
          const sold = (interval === "year" ? priced.year : priced.month).includes(p.id);
          const lit = p.id === highlight;
          return (
            <li key={p.id} className={cn("relative flex flex-col overflow-hidden rounded-2xl border p-6 transition-colors",
              lit ? "border-signal/45 bg-[radial-gradient(120%_70%_at_50%_0%,color-mix(in_oklab,var(--signal)_14%,transparent),transparent_70%)] shadow-[0_0_0_1px_color-mix(in_oklab,var(--signal)_30%,transparent),0_24px_60px_-30px_color-mix(in_oklab,var(--signal)_60%,transparent)]"
                : "bg-foreground/[0.02] hover:border-foreground/20")}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-medium">{p.name}</h3>
                {lit && <span className="rounded-full bg-signal px-2.5 py-0.5 text-[11px] font-medium text-white">Recommended</span>}
              </div>
              <p className="mt-5 flex items-baseline gap-1">
                <span className="text-[44px] font-semibold leading-none tracking-[-0.045em] tabular-nums">{formatPrice(price.perMonthCents, p.currency)}</span>
                <span className="text-[14px] text-muted-foreground">/month</span>
              </p>
              <p className="mt-2 min-h-[18px] text-[12px] text-muted-foreground">
                {interval === "year" && p.priceCentsYearly
                  ? <>{formatPrice(p.priceCentsYearly, p.currency)} billed yearly{price.saveCents > 0 && <span className="text-signal"> · save {formatPrice(price.saveCents, p.currency)}</span>}</>
                  : "Billed monthly"}
              </p>
              <div className="mt-6 grid grid-cols-2 overflow-hidden rounded-xl border bg-background/40">
                <span className="grid gap-0.5 p-3">
                  <span className="text-[20px] font-semibold leading-none tabular-nums">{n(p.monthlyMentionLimit)}</span>
                  <span className="text-[11px] text-muted-foreground">mentions / month</span>
                </span>
                <span className="grid gap-0.5 border-l p-3">
                  <span className="text-[20px] font-semibold leading-none tabular-nums">{p.maxKeywords}</span>
                  <span className="text-[11px] text-muted-foreground">keyword{p.maxKeywords === 1 ? "" : "s"}</span>
                </span>
              </div>
              <ul className="mb-7 mt-6 grid gap-2.5 text-[13px]">
                {lines(p).map((l) => (
                  <li key={l} className="flex items-start gap-2.5">
                    <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full", lit ? "bg-signal/15 text-signal" : "bg-foreground/[0.07] text-foreground/80")}>
                      <Check className="size-2.5" strokeWidth={3} aria-hidden />
                    </span>
                    {l}
                  </li>
                ))}
              </ul>
              <div className="mt-auto">
                {disabled || !sold ? (
                  <Button disabled variant={lit ? "default" : "secondary"} className="h-10 w-full" title={disabled ?? undefined}>{sold ? `Choose ${p.name}` : "Not available yet"}</Button>
                ) : mode === "change" ? (
                  <ChangePlanButton workspaceId={workspaceId} planId={p.id} interval={interval} variant={lit ? "default" : "secondary"} label={`Upgrade to ${p.name}`} />
                ) : (
                  <CheckoutButton workspaceId={workspaceId} planId={p.id} interval={interval} returnTo={returnTo} variant={lit ? "default" : "secondary"} label={`Choose ${p.name}`} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {disabled && <p className="text-[12px] text-muted-foreground">{disabled}</p>}
    </div>
  );
}
