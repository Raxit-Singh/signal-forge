import type { Metadata } from "next";
import Link from "next/link";
import { createPublicClient } from "@/lib/supabase/public";
import { formatPrice, intervalPrice, planForSale, type Plan, type PlanRow } from "@/lib/domain/plans";
import { PageJsonLd } from "@/components/json-ld";
import { Pricing } from "@/components/landing/pricing";
import { Faq } from "@/components/landing/faq";
import { signedOutStart } from "@/lib/early-access";

// Prices and limits come from the plans table; the search title and description name the entry price.
const TITLE = "Heardex Pricing: Plans for Product Teams";

async function publicPlans(): Promise<Plan[]> {
  const { data } = await createPublicClient().from("plans").select("*").eq("is_public", true).order("sort_order");
  return (data ?? []).map((r) => planForSale(r as PlanRow)).filter((p) => !p.retired);
}

const fromPrice = (plans: Plan[]) => {
  const first = plans.filter((p) => p.priceCentsMonthly > 0).sort((a, b) => a.priceCentsMonthly - b.priceCentsMonthly)[0];
  return first ? formatPrice(first.priceCentsMonthly, first.currency) : null;
};

const describe = (plans: Plan[]) => {
  const from = fromPrice(plans);
  return `Heardex has a free plan${from ? ` and paid plans from ${from}/month` : ""}, billed monthly or yearly. No charge for extra mentions. Compare keywords, mentions and history.`;
};

export async function generateMetadata(): Promise<Metadata> {
  const description = describe(await publicPlans());
  return { title: { absolute: TITLE }, description, alternates: { canonical: "/pricing" }, openGraph: { title: TITLE, description, url: "/pricing" } };
}

// Rebuilt at most hourly, so price changes show up.
export const revalidate = 3600;

const n = (v: number) => v.toLocaleString("en-US");
const every = (min: number) => (min >= 1440 ? "Once a day" : min <= 60 ? "Hourly" : `Every ${Math.round(min / 60)} hours`);
const history = (days: number) => (days % 365 === 0 ? `${days / 365} year${days === 365 ? "" : "s"}` : `${n(days)} days`);

/** One row per thing that differs between plans, each cell read from the plan. */
const ROWS: Array<[string, (p: Plan) => string]> = [
  ["Price, monthly", (p) => (p.priceCentsMonthly ? `${formatPrice(p.priceCentsMonthly, p.currency)}/month` : "Free")],
  ["Price, yearly", (p) => (!p.priceCentsMonthly ? "Free" : p.priceCentsYearly ? `${formatPrice(p.priceCentsYearly, p.currency)}/year (${formatPrice(intervalPrice(p, "year").perMonthCents, p.currency)}/month)` : "Monthly only")],
  ["Keywords", (p) => n(p.maxKeywords)],
  ["Mentions a month", (p) => n(p.monthlyMentionLimit)],
  ["Products", (p) => n(p.maxProducts)],
  ["Competitors per product", (p) => (p.maxCompetitorsPerProduct ? n(p.maxCompetitorsPerProduct) : "–")],
  ["History search", (p) => history(p.historyDays)],
  ["Checked", (p) => every(p.monitoringIntervalMinutes)],
  ["Platforms", (p) => (p.priceCentsMonthly ? "All, incl. Reddit, X, LinkedIn, news and the web" : "Hacker News, GitHub, Stack Overflow, Bluesky, DEV, app reviews")],
  ["Reports", (p) => (p.features.daily_reports ? "Daily and weekly" : p.features.weekly_reports ? "Weekly" : "–")],
  ["Issues ranked by AI", (p) => (p.features.feedback_intelligence ? "Yes" : "–")],
  ["MCP connector", () => "Yes"],
  ["Extra mentions", () => "Never charged"],
];

export default async function PricingPage() {
  const plans = await publicPlans();
  const start = signedOutStart();
  const description = describe(plans);
  return (
    <article className="mx-auto pb-[clamp(48px,8vh,96px)]">
      <PageJsonLd kind="page" path="/pricing" name={TITLE} description={description} crumbs={[{ name: "Pricing", path: "/pricing" }]} />
      <Pricing plans={plans} start={start} title="Heardex pricing" />

      {plans.length > 0 && (
        <section aria-labelledby="compare-title" className="hx-frame hx-rise mx-auto max-w-[1560px]">
          <h2 id="compare-title" className="text-[clamp(28px,3vw,44px)] font-semibold tracking-[-0.03em]">Compare plans</h2>
          <div className="hx-alt-table is-plans mt-6 overflow-x-auto">
            <table className="min-w-[720px]">
              <thead>
                <tr><th scope="col" className="w-[20%]"><span className="sr-only">Feature</span></th>{plans.map((p) => <th key={p.id} scope="col">{p.name}</th>)}</tr>
              </thead>
              <tbody>
                {ROWS.map(([label, cell]) => (
                  <tr key={label}><th scope="row">{label}</th>{plans.map((p) => <td key={p.id}>{cell(p)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-[13px] text-[var(--muted)]">
            Prices in US dollars, plus any sales tax shown at checkout. Comparing with another tool? See <Link href="/alternatives" className="hx-link underline underline-offset-2">alternatives</Link>.
          </p>
        </section>
      )}

      <Faq plans={plans} />
    </article>
  );
}
