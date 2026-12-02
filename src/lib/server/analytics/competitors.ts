import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  alignDaily, comparableSources, comparisonWindow, headToHead, shareOfVoice, summarizeSentiment,
  type ComparisonWindow, type HeadMention, type HeadToHead, type Entity, type SentimentCounts, type SentimentSummary, type VoiceRow,
} from "@/lib/analytics/competitors";
import { zonedDayStart } from "@/lib/analytics/buzz";

export interface CompetitorRow {
  id: string;
  name: string;
  websiteUrl: string | null;
  keywords: string[];
  enabled: boolean;
  trackingProductId: string | null;
  trackedSince: string | null;
  /** Past mentions were fetched when it was added (or later). */
  hasHistory: boolean;
}

export interface CompetitorComparison {
  competitors: CompetitorRow[];
  /** Entities compared (the product first, then enabled competitors in the order they were added). */
  entities: Array<{ id: string; name: string; isProduct: boolean }>;
  window: ComparisonWindow;
  sources: { common: string[]; excluded: Array<{ source: string; missingFor: string[] }> };
  voice: VoiceRow[];
  daily: Array<Record<string, number | string>>;
  sentiment: Array<{ id: string; name: string; isProduct: boolean; summary: SentimentSummary }>;
  head: HeadToHead | null;
}

/** Competitor settings plus the comparison over the requested range (as the viewer, under RLS). */
export async function getCompetitorComparison(
  sb: SupabaseClient,
  product: { id: string; name: string; createdAt: string },
  range: { from: Date; to: Date },
  tz: string,
  opts: { head?: boolean } = {},
): Promise<CompetitorComparison> {
  const { data: comps, error } = await sb.from("competitors")
    .select("id, name, website_url, keywords, enabled, tracking_product_id, created_at")
    .eq("product_id", product.id).order("created_at").order("id");
  if (error) throw new Error(`load competitors: ${error.message}`);
  const competitors: CompetitorRow[] = (comps ?? []).map((c) => ({
    id: c.id as string, name: c.name as string, websiteUrl: (c.website_url as string | null) ?? null, keywords: (c.keywords as string[]) ?? [],
    enabled: Boolean(c.enabled), trackingProductId: (c.tracking_product_id as string | null) ?? null, trackedSince: c.created_at as string, hasHistory: false,
  }));

  const active = competitors.filter((c) => c.enabled && c.trackingProductId);
  const ids = [product.id, ...active.map((c) => c.trackingProductId!)];
  const [{ data: queries }, { data: history }] = await Promise.all([
    sb.from("monitoring_queries").select("product_id, provider").in("product_id", ids).eq("enabled", true),
    sb.from("products").select("id, history_start").in("id", ids),
  ]);
  const sourcesOf = (id: string) => [...new Set((queries ?? []).filter((q) => q.product_id === id).map((q) => q.provider as string))];
  // Covered since: when tracking began, or earlier when a historical search reached further back.
  const historyStart = new Map((history ?? []).filter((h) => h.history_start).map((h) => [h.id as string, new Date(h.history_start as string)]));
  for (const c of competitors) c.hasHistory = Boolean(c.trackingProductId && historyStart.has(c.trackingProductId));
  const since = (id: string, tracked: string) => {
    const t = new Date(tracked), h = historyStart.get(id);
    return h && h < t ? h : t;
  };

  const entities: Entity[] = [
    { id: product.id, name: product.name, isProduct: true, trackedSince: since(product.id, product.createdAt), sources: sourcesOf(product.id) },
    ...active.map((c) => ({ id: c.trackingProductId!, name: c.name, isProduct: false, trackedSince: since(c.trackingProductId!, c.trackedSince!), sources: sourcesOf(c.trackingProductId!) })),
  ];
  const fromDay = zonedDayStart(range.from, tz);
  const window = comparisonWindow(fromDay, range.to, entities);
  const sources = comparableSources(entities);
  const meta = entities.map((e) => ({ id: e.id, name: e.name, isProduct: e.isProduct }));

  if (active.length === 0 || window.empty || sources.common.length === 0) {
    return { competitors, entities: meta, window, sources, voice: [], daily: [], sentiment: [], head: null };
  }

  const p = { p_from: window.from.toISOString(), p_to: window.to.toISOString() };
  const results = await Promise.all(entities.map(async (e) => {
    const [series, feedback, said] = await Promise.all([
      sb.rpc("buzz_series", { p_product_id: e.id, ...p, p_bucket: "day", p_tz: tz, p_sources: sources.common }),
      sb.rpc("feedback_daily", { p_product_id: e.id, ...p, p_tz: tz }),
      // What people said: classified, relevant originals on the shared sources, newest first.
      opts.head === false ? Promise.resolve({ data: [], error: null }) : sb.from("mentions").select("sentiment, feedback_category, ai_area, title, content, source_url, source, engagement_score")
        .eq("product_id", e.id).eq("relevance_status", "relevant").eq("dedup_kind", "original")
        .not("feedback_category", "is", null).in("source", sources.common)
        .gte("published_at", p.p_from).lt("published_at", p.p_to)
        .order("published_at", { ascending: false }).limit(2000),
    ]);
    if (said.error) throw new Error(`load mentions failed (${said.error.code ?? "db"})`);
    if (series.error) throw new Error(`buzz_series failed (${series.error.code ?? "db"})`);
    if (feedback.error) throw new Error(`feedback_daily failed (${feedback.error.code ?? "db"})`);
    const perDay = new Map<string, number>();
    for (const r of (series.data ?? []) as Array<{ bucket_start: string; relevant: number }>) {
      const day = dayIn(new Date(r.bucket_start), tz);
      perDay.set(day, (perDay.get(day) ?? 0) + Number(r.relevant ?? 0));
    }
    const mentions: HeadMention[] = (said.data ?? []).map((m) => ({
      entityId: e.id, sentiment: m.sentiment as string | null, category: m.feedback_category as string | null, area: m.ai_area as string | null,
      title: m.title as string | null, content: m.content as string | null, url: m.source_url as string | null, source: m.source as string,
      engagement: Number(m.engagement_score ?? 0),
    }));
    return { e, days: [...perDay].map(([day, mentions]) => ({ day, mentions })), feedback: (feedback.data ?? []) as SentimentCounts[], mentions };
  }));

  return {
    competitors, entities: meta, window, sources,
    voice: shareOfVoice(results.map((r) => ({ id: r.e.id, name: r.e.name, isProduct: r.e.isProduct, mentions: r.days.reduce((s, d) => s + d.mentions, 0) }))),
    daily: alignDaily(window.from, window.to, results.map((r) => ({ id: r.e.id, days: r.days })), (d) => dayIn(d, tz)),
    sentiment: results.map((r) => ({ id: r.e.id, name: r.e.name, isProduct: r.e.isProduct, summary: summarizeSentiment(r.feedback) })),
    head: opts.head === false ? null : headToHead(entities.map((e) => e.id), results.flatMap((r) => r.mentions)),
  };
}

/** Calendar day (YYYY-MM-DD) of an instant in a time zone. */
function dayIn(t: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}
