"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatPrice, intervalPrice, type BillingInterval, type Plan } from "@/lib/domain/plans";
import { ChangePlanButton, CheckoutButton } from "@/app/(app)/settings/billing/release-form";

const n = (v: number) => v.toLocaleString("en-US");

/** The few things that differ between plans, in short words. */
function lines(p: Plan) {
  return [
    `${n(p.monthlyMentionLimit)} mentions a month`,
    `${p.maxKeywords} keyword${p.maxKeywords === 1 ? "" : "s"}`,
    `${p.maxProducts} product${p.maxProducts === 1 ? "" : "s"}`,
    p.maxCompetitorsPerProduct > 0 ? `${p.maxCompetitorsPerProduct} competitor${p.maxCompetitorsPerProduct === 1 ? "" : "s"}` : null,
    `${n(p.historyDays)} days of history`,
    "All platforms",
  ].filter((l): l is string => Boolean(l));
}

/**
 * Paid plans side by side with a monthly/yearly switch and one button each.
 * "checkout" starts a new subscription; "change" moves an existing one.
 */
export function PlanCards({ plans, priced, workspaceId, mode, returnTo, highlight, initialInterval = "month", disabled }: {
  plans: Plan[];
  priced: { month: string[]; year: string[] };
  workspaceId: string;
  mode: "checkout" | "change";
  returnTo?: string;
  highlight?: string;
  initialInterval?: BillingInterval;
  /** Why buying isn't possible here (no online payment, not the owner); buttons are disabled. */
  disabled?: string | null;
}) {
  const [interval, setInterval] = useState<BillingInterval>(initialInterval);
  const hasYearly = plans.some((p) => p.priceCentsYearly && priced.year.includes(p.id));
  const best = Math.max(0, ...plans.map((p) => intervalPrice(p, "year").saveCents));

  return (
    <div className="grid gap-4">
      {hasYearly && (
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <div className="inline-flex rounded-full border p-0.5" role="group" aria-label="Billing">
            {(["month", "year"] as const).map((i) => (
              <button key={i} type="button" aria-pressed={interval === i} onClick={() => setInterval(i)}
                className="rounded-full px-3.5 py-1 text-muted-foreground aria-[pressed=true]:bg-foreground aria-[pressed=true]:text-background">
                {i === "month" ? "Monthly" : "Yearly"}
              </button>
            ))}
          </div>
          {best > 0 && <span className={interval === "year" ? "text-signal" : "text-muted-foreground"}>Save up to {formatPrice(best, plans[0]!.currency)} a year</span>}
        </div>
      )}
      <ul className={cn("grid gap-3", plans.length > 2 ? "md:grid-cols-3" : plans.length === 2 ? "sm:grid-cols-2" : "")}>
        {plans.map((p) => {
          const price = intervalPrice(p, interval);
          const sold = (interval === "year" ? priced.year : priced.month).includes(p.id);
          const lit = p.id === highlight;
          return (
            <li key={p.id} className={cn("panel flex flex-col rounded-xl p-5", lit && "border-signal/50 shadow-[0_0_0_1px_color-mix(in_oklab,var(--signal)_35%,transparent)]")}>
              <h3 className="text-[15px] font-medium">{p.name}</h3>
              <p className="mt-3 flex items-baseline gap-1">
                <span className="text-[32px] font-semibold leading-none tracking-[-0.04em] tabular-nums">{formatPrice(price.perMonthCents, p.currency)}</span>
                <span className="text-[13px] text-muted-foreground">/month</span>
              </p>
              <p className="mt-1 min-h-[18px] text-[12px] text-muted-foreground">
                {interval === "year" && p.priceCentsYearly ? `${formatPrice(p.priceCentsYearly, p.currency)} billed yearly` : "Billed monthly"}
              </p>
              <ul className="mt-4 mb-5 grid gap-1.5 text-[13px]">
                {lines(p).map((l) => (
                  <li key={l} className="flex items-start gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-positive" aria-hidden />{l}</li>
                ))}
              </ul>
              <div className="mt-auto">
                {disabled || !sold ? (
                  <Button disabled className="w-full" title={disabled ?? undefined}>{sold ? `Choose ${p.name}` : "Not available yet"}</Button>
                ) : mode === "change" ? (
                  <ChangePlanButton workspaceId={workspaceId} planId={p.id} interval={interval} label={`Upgrade to ${p.name}`} />
                ) : (
                  <CheckoutButton workspaceId={workspaceId} planId={p.id} interval={interval} returnTo={returnTo} label={`Choose ${p.name}`} />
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
