import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Hash, History, Layers, Minus, PackagePlus, PieChart } from "lucide-react";
import { StopScan } from "@/components/scan/stop-scan";
import { createClient } from "@/lib/supabase/server";
import { getActiveProduct, getWorkspaceUsage, hasRole, requireWorkspace } from "@/lib/server/session";
import { getBackfillStatus } from "@/lib/server/collection/backfill-status";
import { loadHistoryFormProps } from "@/lib/server/history-form";
import { HistoryForm } from "@/components/history/history-form";
import { BackfillProgress } from "@/components/history/backfill-progress";
import { getMonitoringOverview, type PlatformMonitoring } from "@/lib/server/collection/monitoring-overview";
import { formatInterval } from "@/lib/sources/adaptive";
import { formatRelative, formatTime } from "@/lib/format";
import { AutoRefresh, RelativeTime } from "@/components/time";
import { getTimeZone } from "@/lib/server/timezone";
import { EmptyState, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/primitives";
import { CountUp } from "@/components/motion";
import { BrandLogo } from "@/components/brand-logo";
import { getKeywordRankings, type KeywordRankings } from "@/lib/server/collection/keyword-rankings";
import { parseRange } from "@/lib/domain/date-range";
import type { KeywordPerformance } from "@/lib/analytics/keyword-ranking";

export const metadata: Metadata = { title: "Monitoring" };

/** Request time (kept outside render bodies for the purity lint rule). */
function requestTime() {
  return Date.now();
}

export default async function MonitoringPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const tz = await getTimeZone();
  const at = (d: string | Date) => formatTime(d, tz);
  const { workspace } = await requireWorkspace();
  const product = await getActiveProduct(workspace.id);
  if (!product) {
    return (
      <>
        <PageHeader title="Monitoring" />
        <EmptyState icon={PackagePlus} title="Add a product first" action={{ href: "/onboarding/product", label: "Add product" }}>{null}</EmptyState>
      </>
    );
  }
  const canEdit = hasRole(workspace.role, "admin");
  const range = parseRange(await searchParams, new Date());
  const [o, backfill, usage] = await Promise.all([
    getMonitoringOverview(product.id, workspace.id),
    getBackfillStatus(product.id),
    getWorkspaceUsage(workspace.id),
  ]);
  const sb = await createClient();
  const [k, { data: scan }] = await Promise.all([
    getKeywordRankings(sb, product.id, o, range),
    sb.from("products").select("scan_paused_at").eq("id", product.id).maybeSingle(),
  ]);
  const stoppedAt = (scan?.scan_paused_at as string | null) ?? null;
  const backfillActive = Boolean(backfill && ["queued", "searching", "paused"].includes(backfill.status));
  const historyForm = canEdit && !backfillActive ? await loadHistoryFormProps(product.id) : null;
  const now = requestTime();
  const runnable = (p: PlatformMonitoring) => p.groups > 0 && p.state !== "not_configured" && p.state !== "not_enabled";
  const active = o.platforms.filter(runnable);
  // One identity colour per platform, in mention order (same palette as Trends).
  const ENTITY = ["var(--entity-1)", "var(--entity-2)", "var(--entity-3)", "var(--entity-4)", "var(--entity-5)", "var(--entity-6)"];
  const colorOf = new Map(platformOrder(k).map((id, i) => [id, ENTITY[i] ?? GREY]));
  const pausedKeywords = o.keywordCoverage.filter((kw) => kw.paused).length;
  const monitoredKeywords = o.keywordCoverage.length - pausedKeywords;
  const lastScan = active.map((p) => p.lastScanAt).filter((x): x is string => Boolean(x)).sort().at(-1) ?? null;
  const nextScan = active.map((p) => p.nextScanAt).filter((x): x is string => Boolean(x)).sort()[0] ?? null;
  const periodLabel = range.label.toLowerCase();

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-10">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1.5">
          <h1 className="text-[34px] font-medium leading-[1.05] tracking-[-0.035em] sm:text-[44px]">Monitoring</h1>
          <p className="text-[14px] text-muted-foreground">{product.name} · {periodLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`panel flex h-10 items-center gap-2 rounded-full px-4 text-[13px] ${stoppedAt ? "text-warning" : ""}`}
            data-testid={stoppedAt ? "scan-stopped" : undefined} title={stoppedAt ? `Stopped ${at(stoppedAt)}` : undefined}>
            <span className={`size-2 rounded-full ${stoppedAt ? "bg-warning" : "breathe bg-positive"}`} aria-hidden />
            {stoppedAt ? "Scanning stopped" : "Scanning live"}
          </span>
          {canEdit && <StopScan productId={product.id} productName={product.name} stopped={Boolean(stoppedAt)} />}
        </div>
      </header>

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat i={0} label={`Total mentions · ${periodLabel}`} value={<CountUp value={k.totalMentions} />} accent />
        <Stat i={1} label="Active platforms" value={String(active.length)} />
        <Stat i={2} label="Keywords monitored" value={String(monitoredKeywords)} hint={pausedKeywords ? `${pausedKeywords} paused` : undefined} />
        <Stat i={3} label="Next scan" value={stoppedAt ? "Stopped" : !nextScan ? "–" : <RelativeTime value={new Date(nextScan).toISOString()} dueLabel="Due now" />}
          hint={lastScan ? <>Last: <RelativeTime value={new Date(lastScan).toISOString()} /></> : undefined} />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 xl:grid-cols-12">
        <Card i={5} title="Keywords" icon={Hash} className="xl:col-span-7">
          {k.keywords.length === 0
            ? <p className="text-[13px] text-muted-foreground">No keywords. <Link href="/settings/products" className="underline">Add keywords</Link></p>
            : <KeywordList rows={k.keywords} colorOf={colorOf} />}
        </Card>
        <Card i={6} title="By platform" icon={PieChart} className="xl:col-span-5">
          <PlatformDonut rows={k.platforms} total={k.totalMentions} colorOf={colorOf} />
        </Card>
      </div>

      <Card i={7} title="Platforms" icon={Layers}>
        {k.platforms.length === 0
          ? <p className="text-[13px] text-muted-foreground">No platforms yet. <Link href="/settings/products" className="underline">Add keywords</Link></p>
          : <PlatformTable rows={k.platforms} now={now} stopped={Boolean(stoppedAt)} at={at} colorOf={colorOf} />}
      </Card>

      {(historyForm && !backfill) || backfillActive ? (
        <Card i={8} title={backfillActive ? "Historical search" : "Search the past"} icon={History} id="history">
          {backfill && ["queued", "searching"].includes(backfill.status) && <AutoRefresh everyMs={15_000} />}
          {backfillActive && backfill && (
            <BackfillProgress status={backfill} allowanceRemaining={usage?.mentionsRemaining ?? null} renewsOn={usage ? usage.periodEnd.slice(0, 10) : null} />
          )}
          {!backfill && historyForm && <HistoryForm {...historyForm} />}
        </Card>
      ) : null}
    </div>
  );
}

/** Platforms with mentions, busiest first (the order identity colours are given in). */
function platformOrder(k: KeywordRankings) {
  return k.platforms.filter((p) => (p.mentions ?? 0) > 0).map((p) => p.id);
}

const GREY = "color-mix(in oklab, var(--foreground) 22%, transparent)";
const shortName = (n: string) => n.replace(/ \/ Stack Exchange$/, "");

function Card({ title, icon: Icon, i, className = "", id, children }: {
  title: string; icon: typeof Hash; i: number; className?: string; id?: string; children: React.ReactNode;
}) {
  return (
    <section id={id} className={`panel rise flex min-w-0 flex-col gap-4 rounded-xl p-5 ${className}`} style={{ ["--d" as string]: `${120 + i * 40}ms` }} aria-label={title}>
      <h2 className="flex items-center gap-2 text-[13px] font-normal text-muted-foreground"><Icon className="size-3.5" aria-hidden />{title}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value, hint, i = 0, accent }: { label: string; value: React.ReactNode; hint?: React.ReactNode; i?: number; accent?: boolean }) {
  return (
    <div className="panel rise grid min-w-0 content-start gap-2 rounded-xl p-4" style={{ ["--d" as string]: `${60 + i * 40}ms` }}>
      <span className="truncate text-[12px] text-muted-foreground">{label}</span>
      <span className={`truncate text-[28px] font-semibold leading-none tracking-[-0.035em] tabular-nums ${accent ? "text-signal" : ""}`}>{value}</span>
      {hint && <span className="truncate text-[12px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** Platform share as a donut with a legend (identity colours shared with the keyword bars and table). */
function PlatformDonut({ rows, total, colorOf }: { rows: KeywordRankings["platforms"]; total: number; colorOf: Map<string, string> }) {
  const items = rows.filter((r) => (r.mentions ?? 0) > 0);
  const sum = items.reduce((t, r) => t + (r.mentions ?? 0), 0);
  if (sum === 0) return <p className="grid min-h-40 flex-1 place-content-center rounded-xl border border-dashed text-[13px] text-muted-foreground">No mentions yet</p>;
  const r = 62, c = 2 * Math.PI * r, gap = items.length > 1 ? 6 : 0;
  const lens = items.map((it) => ((it.mentions ?? 0) / sum) * c);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((t, x) => t + x, 0));
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-6">
      <div className="relative shrink-0" style={{ width: 160, height: 160 }}>
        <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden>
          {items.map((it, i) => (
            <circle key={it.id} cx="80" cy="80" r={r} fill="none" stroke={colorOf.get(it.id) ?? GREY} strokeWidth="18"
              strokeDasharray={`${Math.max(0.5, lens[i]! - gap)} ${c}`} strokeDashoffset={-starts[i]!} className="fade-in" style={{ ["--d" as string]: `${400 + i * 90}ms` }} />
          ))}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <CountUp value={total} className="text-[30px] font-semibold leading-none tracking-[-0.04em]" />
          <span className="mt-1 text-[12px] text-muted-foreground">mentions</span>
        </div>
      </div>
      <ul className="grid max-w-sm gap-2 text-[13px]" style={{ flex: "1 1 13rem", minWidth: 0 }}>
        {items.slice(0, 7).map((it) => (
          <li key={it.id} className="flex min-w-0 items-center gap-2.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf.get(it.id) ?? GREY }} aria-hidden />
            <BrandLogo source={it.id} variant="brand" size={15} />
            <span className="min-w-0 flex-1 truncate" title={it.name}>{shortName(it.name)}</span>
            <span className="shrink-0 whitespace-nowrap text-[12px] tabular-nums text-muted-foreground">{(it.mentions ?? 0).toLocaleString("en-US")}</span>
            <span className="w-9 shrink-0 text-right text-[12px] font-medium tabular-nums">{it.sharePct ?? 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Growth({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-[12px] text-muted-foreground">–</span>;
  const Icon = pct > 0 ? ArrowUpRight : pct < 0 ? ArrowDownRight : Minus;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[12px] font-medium tabular-nums ${pct > 0 ? "text-positive" : pct < 0 ? "text-signal" : "text-muted-foreground"}`}>
      <Icon className="size-3.5" aria-hidden />{pct > 0 ? "+" : ""}{pct}%
    </span>
  );
}

function ShareBar({ pct, color }: { pct: number | null; color?: string }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.07]" aria-hidden>
      <span className="grow-x block h-full rounded-full" style={{ width: `${pct ?? 0}%`, background: color ?? "color-mix(in oklab, var(--foreground) 75%, transparent)" }} />
    </span>
  );
}

function KeywordList({ rows, colorOf }: { rows: KeywordPerformance[]; colorOf: Map<string, string> }) {
  return (
    <ul className="-mx-5 divide-y divide-foreground/[0.06] border-y border-foreground/[0.06]" aria-label="Keyword performance">
      {rows.map((kw) => {
        const scanned = kw.platforms.filter((p) => p.mentions !== null && p.mentions > 0);
        return (
          <li key={kw.term}>
            <details className="group">
              <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-4 sm:grid-cols-[minmax(0,1fr)_auto_auto_1rem] gap-y-2 px-5 py-3 text-[13px] transition-colors hover:bg-foreground/[0.03] [&::-webkit-details-marker]:hidden">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium" title={kw.term}>{kw.term}</span>
                  {kw.kind === "exact_name" && <Badge>Brand</Badge>}
                  {kw.paused && <Badge tone="warning">Paused</Badge>}
                </span>
                <span className="text-right tabular-nums">
                  {kw.paused ? "–" : kw.mentions === null ? <span className="text-[12px] text-muted-foreground">Not scanned yet</span> : `${kw.mentions.toLocaleString("en-US")} mentions`}
                </span>
                <span className="hidden w-16 text-right sm:block"><Growth pct={kw.growthPct} /></span>
                <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                {!kw.paused && scanned.length > 0 && (
                  <span className="col-span-full flex items-center gap-3">
                    <span className="flex h-1.5 flex-1 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                      {scanned.map((p) => <span key={p.id} className="grow-x h-full rounded-full" style={{ flex: Math.max(p.sharePct ?? 0, 1), background: colorOf.get(p.id) ?? GREY }} />)}
                    </span>
                    {kw.best && <span className="shrink-0 text-[12px] text-muted-foreground">Best: <span className="text-foreground">{shortName(kw.best.name)}</span></span>}
                  </span>
                )}
              </summary>
              {kw.paused ? (
                <p className="px-5 pb-3 text-[12px] text-muted-foreground">Over your plan&apos;s keyword limit</p>
              ) : kw.platforms.length === 0 ? (
                <p className="px-5 pb-3 text-[12px] text-muted-foreground">No platform supports this keyword</p>
              ) : (
                <ol className="grid gap-2 px-5 pb-4 pt-1" aria-label={`${kw.term} platform ranking`}>
                  {kw.platforms.map((p) => (
                    <li key={p.id} className="grid grid-cols-[1.25rem_minmax(6rem,9rem)_1fr_auto] items-center gap-3 text-[12px]">
                      <span className="tabular-nums text-muted-foreground">{p.rank ? `${p.rank}.` : "–"}</span>
                      <span className="truncate font-medium">{shortName(p.name)}</span>
                      <ShareBar pct={p.sharePct} color={colorOf.get(p.id)} />
                      <span className="flex items-center justify-end gap-2 tabular-nums">
                        {p.mentions === null ? <span className="text-muted-foreground">Not scanned yet</span> : p.mentions.toLocaleString("en-US")}
                        <Growth pct={p.growthPct} />
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </details>
          </li>
        );
      })}
    </ul>
  );
}

function PlatformTable({ rows, now, stopped, at, colorOf }: { rows: KeywordRankings["platforms"]; now: number; stopped: boolean; at: (d: string) => string; colorOf: Map<string, string> }) {
  const next = (p: KeywordRankings["platforms"][number]["platform"]) =>
    stopped ? "Stopped" : !p.nextScanAt ? "–" : new Date(p.nextScanAt).getTime() <= now ? "Due now" : formatRelative(new Date(p.nextScanAt), new Date(now));
  return (
    <>
      <div className="-mx-5 hidden md:block">
        <table className="w-full text-[13px]" aria-label="Overall platform performance">
          <thead className="text-left text-[12px] text-muted-foreground">
            <tr className="border-y border-foreground/[0.06]">
              <th scope="col" className="w-12 py-2.5 pl-5 font-normal">#</th>
              <th scope="col" className="py-2.5 font-normal">Platform</th>
              <th scope="col" className="py-2.5 text-right font-normal">Mentions</th>
              <th scope="col" className="w-44 py-2.5 pl-6 font-normal">Share</th>
              <th scope="col" className="py-2.5 text-right font-normal">Growth</th>
              <th scope="col" className="py-2.5 pl-6 font-normal">Checked</th>
              <th scope="col" className="py-2.5 pr-5 font-normal">Next check</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-foreground/[0.04] transition-colors last:border-0 hover:bg-foreground/[0.025]">
                <td className="py-3 pl-5 tabular-nums text-muted-foreground">{r.rank ?? "–"}</td>
                <td className="py-3 font-medium">
                  <span className="flex items-center gap-2.5"><BrandLogo source={r.id} variant="brand" size={16} />{shortName(r.name)}</span>
                </td>
                <td className="py-3 text-right tabular-nums">{r.mentions === null ? "–" : r.mentions.toLocaleString("en-US")}</td>
                <td className="py-3 pl-6">
                  <span className="flex items-center gap-2.5"><ShareBar pct={r.sharePct} color={colorOf.get(r.id)} /><span className="w-9 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">{r.sharePct === null ? "" : `${r.sharePct}%`}</span></span>
                </td>
                <td className="py-3 text-right"><Growth pct={r.growthPct} /></td>
                <td className="py-3 pl-6 tabular-nums text-muted-foreground">{r.platform.intervalMinutes ? `every ${formatInterval(r.platform.intervalMinutes)}` : "–"}</td>
                <td className="py-3 pr-5 tabular-nums" title={r.platform.nextScanAt ? at(r.platform.nextScanAt) : undefined}>{next(r.platform)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="grid gap-2 md:hidden" aria-label="Overall platform performance">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-2 rounded-xl border border-foreground/[0.08] p-3.5 text-[13px]">
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium"><BrandLogo source={r.id} variant="brand" size={15} />{shortName(r.name)}</span>
              <span className="tabular-nums">{r.mentions === null ? "–" : r.mentions.toLocaleString("en-US")}</span>
            </span>
            <ShareBar pct={r.sharePct} color={colorOf.get(r.id)} />
            <span className="flex flex-wrap justify-between gap-2 text-[12px] text-muted-foreground">
              <Growth pct={r.growthPct} />
              <span>{r.platform.intervalMinutes ? `Every ${formatInterval(r.platform.intervalMinutes)}` : "–"} · next {next(r.platform)}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
