import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, PackagePlus, Smile, Swords, Users } from "lucide-react";
import { CountUp } from "@/components/motion";
import { createClient } from "@/lib/supabase/server";
import { getActiveProduct, getWorkspacePlan, getWorkspaceUsage, hasRole, requireWorkspace } from "@/lib/server/session";
import { getCompetitorComparison } from "@/lib/server/analytics/competitors";
import { parseRange } from "@/lib/domain/date-range";
import { integrationInfo } from "@/lib/domain/integrations";
import { formatCount, formatTime } from "@/lib/format";
import { getTimeZone } from "@/lib/server/timezone";
import { EmptyState, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/primitives";
import { AddCompetitorDialog, CompetitorControls, VolumeChart } from "./competitors-client";
import { HeadToHeadSection, ThemesSection } from "./head-to-head";

export const metadata: Metadata = { title: "Competitors" };

type SearchParams = Record<string, string | undefined>;
const sourceName = (id: string) => integrationInfo(id as never)?.name.replace(/ \/ Stack Exchange$/, "") ?? id;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const net = (x: number) => `${x > 0 ? "+" : ""}${Math.round(x * 100)}`;

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const tz = await getTimeZone();
  const at = (d: string | Date) => formatTime(d, tz);
  const { workspace } = await requireWorkspace();
  const product = await getActiveProduct(workspace.id);
  if (!product) {
    return (
      <>
        <PageHeader title="Competitors" />
        <EmptyState icon={PackagePlus} title="Add a product first" action={{ href: "/onboarding/product", label: "Add product" }}>{null}</EmptyState>
      </>
    );
  }

  const sp = await searchParams;
  const range = parseRange(sp, new Date());
  const supabase = await createClient();
  const [{ data: p }, { plan }, usage, { count: keywordsUsed }] = await Promise.all([
    supabase.from("products").select("created_at").eq("id", product.id).single(),
    getWorkspacePlan(workspace.id),
    getWorkspaceUsage(workspace.id),
    // Keywords in use across the workspace's products and competitors (one shared allowance).
    supabase.from("product_aliases").select("id, products!inner(archived_at)", { count: "exact", head: true })
      .eq("workspace_id", workspace.id).eq("enabled", true).is("products.archived_at", null),
  ]);
  const d = await getCompetitorComparison(supabase, { id: product.id, name: product.name, createdAt: p?.created_at as string }, range, tz);
  const canManage = hasRole(workspace.role, "admin");
  const limit = plan.maxCompetitorsPerProduct;
  // You are always the signal red; competitors take identity colours that can't be confused with it (no orange).
  const RIVALS = ["var(--entity-2)", "var(--entity-4)", "var(--entity-1)", "var(--entity-5)", "var(--entity-6)"];
  const colorOf = new Map(d.entities.filter((e) => e.id !== product.id).map((e, i) => [e.id, RIVALS[i % RIVALS.length]!]));
  colorOf.set(product.id, "var(--signal)");
  const keywordsLeft = Math.max(0, plan.maxKeywords - (keywordsUsed ?? 0));
  const addBlocked = limit === 0 ? "Not in your plan"
    : d.competitors.length >= limit ? `Limit reached (${limit})`
    : keywordsLeft < 1 ? "No keywords left" : null;
  const active = d.competitors.filter((c) => c.enabled);

  const you = d.voice.find((v) => v.isProduct);
  const ranked = [...d.voice].sort((a, b) => (b.share ?? 0) - (a.share ?? 0));
  const leader = ranked[0];
  const runnerUp = ranked.find((v) => !v.isProduct);
  const yourSentiment = d.sentiment.find((s) => s.isProduct)?.summary;
  const comparable = active.length > 0 && !d.window.empty && d.sources.common.length > 0;
  const who = d.entities.map((e) => ({ id: e.id, name: e.name, you: e.id === product.id, color: e.id === product.id ? "var(--signal)" : colorOf.get(e.id)! }));
  const maxShare = Math.max(0.01, ...d.voice.map((v) => v.share ?? 0));
  const add = canManage && limit > 0 && (
    <AddCompetitorDialog productId={product.id} disabledReason={addBlocked} keywordsLeft={keywordsLeft}
      mentionsLeft={usage?.mentionsRemaining ?? null} historyDays={plan.historyDays} />
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-10">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1.5">
          <h1 className="text-[34px] font-medium leading-[1.05] tracking-[-0.035em] sm:text-[44px]">Competitors</h1>
          <p className="text-[14px] text-muted-foreground">{product.name} · {range.label.toLowerCase()}</p>
        </div>
        {add}
        {canManage && limit === 0 && (
          <Link href="/settings/billing" className="press flex h-10 items-center rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground">Upgrade</Link>
        )}
      </header>

      {comparable && you ? (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Summary">
          <Tile i={0} label="Your share of voice" value={you.share == null ? "–" : <CountUp value={Math.round(you.share * 100)} suffix="%" />} accent />
          <Tile i={1} label="Leader" value={leader?.id === you.id ? "You" : leader?.name ?? "–"}
            sub={leader?.id === you.id ? (runnerUp?.share != null ? `Next: ${runnerUp.name} ${pct(runnerUp.share)}` : undefined) : leader?.share != null ? pct(leader.share) : undefined} />
          <Tile i={2} label="Your mentions" value={<CountUp value={you.mentions} />} sub={d.window.clamped ? `Since ${formatTime(d.window.from, tz, { dateOnly: true })}` : undefined} />
          <Tile i={3} label="Your net sentiment" value={yourSentiment?.net == null ? "–" : net(yourSentiment.net)} sub={`${active.length} competitor${active.length === 1 ? "" : "s"}`} />
        </section>
      ) : (
        <section className="panel rise grid place-items-center gap-2 rounded-xl px-6 py-12 text-center" data-testid={limit === 0 ? "competitors-not-included" : undefined}>
          <Swords className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-[15px] font-medium">
            {limit === 0 ? "Not in your plan" : active.length === 0 ? "No comparison yet" : d.window.empty ? "Nothing in this period" : "No shared platforms yet"}
          </p>
          {limit > 0 && active.length === 0 && add}
        </section>
      )}

      {comparable && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-12">
            <Card i={4} className="xl:col-span-5" title="Share of voice" icon={Users} testId="share-of-voice">
              <ul className="grid gap-3" aria-label="Share of voice">
                {d.voice.map((v) => (
                  <li key={v.id} className="grid gap-1.5 text-[13px]">
                    <span className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <Dot color={colorOf.get(v.id)} />
                        <span className="truncate font-medium">{v.name}</span>
                        {v.isProduct && <span className="text-[12px] text-muted-foreground">(you)</span>}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        <span className="text-muted-foreground">{formatCount(v.mentions)} mention{v.mentions === 1 ? "" : "s"}</span>
                        {v.share !== null && <span className="ml-2 inline-block w-10 text-right font-semibold">{pct(v.share)}</span>}
                      </span>
                    </span>
                    <span className="block h-2 overflow-hidden rounded-full bg-foreground/[0.06]" aria-hidden>
                      <span className="grow-x block h-full rounded-full" style={{ width: `${((v.share ?? 0) / maxShare) * 100}%`, background: colorOf.get(v.id) }} />
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
                <span title={d.sources.common.map(sourceName).join(", ")}>{d.sources.common.length} platform{d.sources.common.length === 1 ? "" : "s"} compared</span>
                {d.sources.excluded.length > 0 && (
                  <span data-testid="excluded-sources" title={d.sources.excluded.map((x) => `${sourceName(x.source)}: not monitored for ${x.missingFor.join(", ")}`).join("\n")}>
                    · Not compared: {d.sources.excluded.map((x) => sourceName(x.source)).join(", ")}
                  </span>
                )}
              </div>
            </Card>

            <Card i={5} className="xl:col-span-7" title="Mentions per day" icon={BarChart3}>
              <VolumeChart rows={d.daily} entities={who} />
            </Card>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-12">
            <Card i={6} className="xl:col-span-4 xl:self-start" title="Sentiment" icon={Smile} testId="competitor-sentiment">
              <ul className="grid gap-4" aria-label="Sentiment by product">
                {d.sentiment.map((s) => {
                  const c = s.summary;
                  const middle = c.neutral + c.mixed + c.uncertain;
                  return (
                    <li key={s.id} className="grid gap-2 text-[13px]">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2"><Dot color={colorOf.get(s.id)} /><span className="truncate font-medium">{s.name}</span></span>
                        <span className="shrink-0 tabular-nums">
                          <span className="mr-1.5 text-[11px] text-muted-foreground">net</span>
                          <span className={`text-[16px] font-semibold ${(c.net ?? 0) < 0 ? "text-signal" : ""}`}>{c.net === null ? "–" : net(c.net)}</span>
                        </span>
                      </span>
                      {c.classified > 0 ? (
                        <span className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img"
                          aria-label={`${s.name}: ${c.negative} negative, ${middle} neutral, ${c.positive} positive`}>
                          <span className="rounded-full bg-signal" style={{ width: `${(c.negative / c.classified) * 100}%` }} />
                          <span className="rounded-full bg-foreground/20" style={{ width: `${(middle / c.classified) * 100}%` }} />
                          <span className="rounded-full bg-foreground/75" style={{ width: `${(c.positive / c.classified) * 100}%` }} />
                        </span>
                      ) : <span className="text-[12px] text-muted-foreground">Not classified yet.</span>}
                    </li>
                  );
                })}
              </ul>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground" aria-label="Legend">
                <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-signal" aria-hidden />Negative</li>
                <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground/20" aria-hidden />Neutral</li>
                <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground/75" aria-hidden />Positive</li>
              </ul>
            </Card>
            {d.head && <div className="min-w-0 xl:col-span-8"><HeadToHeadSection head={d.head} who={who} /></div>}
          </div>
          {d.head && <ThemesSection head={d.head} who={who} />}
        </>
      )}

      {d.competitors.length > 0 && (
        <section className="panel rise grid gap-1 rounded-xl p-5" aria-labelledby="tracked" style={{ ["--d" as string]: "380ms" }}>
          <div className="flex items-center justify-between gap-3 pb-2">
            <h2 id="tracked" className="text-[13px] text-muted-foreground">Tracked</h2>
            {limit > 0 && <span className="text-[12px] tabular-nums text-muted-foreground">{d.competitors.length} of {limit} used</span>}
          </div>
          <ul className="divide-y divide-foreground/[0.06]" aria-label="Competitors">
            {d.competitors.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-[13px]" data-testid="competitor">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-background"
                  style={{ background: c.enabled && c.trackingProductId ? colorOf.get(c.trackingProductId) : "color-mix(in oklab, var(--foreground) 35%, transparent)" }} aria-hidden>
                  {c.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{c.name}</span>
                    {c.enabled ? <Badge tone="positive">Tracking</Badge> : <Badge>Paused</Badge>}
                  </span>
                  <span className="truncate text-[12px] text-muted-foreground" title={`Since ${at(c.trackedSince!)}`}>
                    {c.keywords.map((k) => `“${k}”`).join(", ")}
                    {c.websiteUrl && <> · {c.websiteUrl.replace(/^https?:\/\//, "")}</>}
                  </span>
                </span>
                {canManage && <CompetitorControls c={c} historyDays={plan.historyDays} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!canManage && d.competitors.length === 0 && <p className="text-[13px] text-muted-foreground">No competitors yet.</p>}
    </div>
  );
}

function Dot({ color }: { color?: string }) {
  return <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />;
}

function Tile({ label, value, sub, i, accent }: { label: string; value: React.ReactNode; sub?: string; i: number; accent?: boolean }) {
  return (
    <div className="panel rise grid min-w-0 content-start gap-2 rounded-xl p-4" style={{ ["--d" as string]: `${60 + i * 50}ms` }}>
      <span className="text-[12px] text-muted-foreground">{label}</span>
      <span className={`truncate text-[28px] font-semibold leading-none tracking-[-0.035em] tabular-nums ${accent ? "text-signal" : ""}`}>{value}</span>
      {sub && <span className="truncate text-[12px] text-muted-foreground">{sub}</span>}
    </div>
  );
}

function Card({ title, icon: Icon, i, className = "", testId, children }: {
  title: string; icon: typeof Users; i: number; className?: string; testId?: string; children: React.ReactNode;
}) {
  return (
    <section className={`panel rise flex min-w-0 flex-col gap-4 rounded-xl p-5 ${className}`} style={{ ["--d" as string]: `${120 + i * 40}ms` }} data-testid={testId} aria-label={title}>
      <h2 className="flex items-center gap-2 text-[13px] font-normal text-muted-foreground"><Icon className="size-3.5" aria-hidden />{title}</h2>
      {children}
    </section>
  );
}
