"use client";

// Sample data about a made-up notes app in the real Issues and Competitors layouts (src/app/(app)/feedback,
// src/app/(app)/competitors), using their own building blocks so the pictures match the product.
import { BarChart3, Bot, Bug, Smile, Sparkles, Users } from "lucide-react";
import { VolumeChart } from "@/app/(app)/competitors/competitors-client";
import { Evidence, IssueKind, PRIORITY_TONE, TREND_LABEL, nameOf, type Member } from "@/components/feedback/issue-parts";
import { Sidebar, Topbar } from "@/components/marketing/demo-dashboard";
import { Badge } from "@/components/ui/primitives";
import type { FeedbackCategory } from "@/lib/ai/types";
import "@/components/marketing/demo-dashboard.css";

export type ListingShot = "issues" | "competitors";

export function ListingScreen({ shot }: { shot: ListingShot }) {
  return (
    <div className="dd" style={{ width: 1440, height: 950, position: "relative" }}>
      <Sidebar kind={shot} owner />
      <div className="dd-main">
        <Topbar title={shot === "issues" ? "Issues" : "Competitors"} />
        <div className="dd-page">{shot === "issues" ? <Issues /> : <Competitors />}</div>
      </div>
    </div>
  );
}

const post = (id: string, source: string, title: string, author: string, at: string): Member =>
  ({ id, source, title, content: null, source_url: "https://example.com", author_display: author, published_at: `${at}T10:00:00Z` });

const ISSUES: Array<{ title: string; category: FeedbackCategory; priority: "critical" | "high"; trend: string; people: number; reports: number; on: string[]; since: string; latest: string; sure: number; posts: Member[] }> = [
  {
    title: "PDF export crashes on long notes", category: "bug_report", priority: "critical", trend: "worsening", people: 36, reports: 39,
    on: ["reddit", "app_store", "github"], since: "Nov 3, 2026", latest: "Nov 22, 2026", sure: 93,
    posts: [
      post("1", "reddit", "Export to PDF crashes every time my note is longer than 40 pages. Third time this week.", "u/maya_sample", "2026-11-22"),
      post("2", "app_store", "Great app until you need a PDF. It closes itself halfway through the export.", "sample_reviewer", "2026-11-21"),
      post("3", "github", "PDF export runs out of memory on large notes", "sample-dev", "2026-11-19"),
    ],
  },
  {
    title: "Sync stalls at 99% after the 1.8 update", category: "bug_report", priority: "high", trend: "growing", people: 21, reports: 24,
    on: ["reddit", "hackernews"], since: "Nov 10, 2026", latest: "Nov 22, 2026", sure: 88,
    posts: [
      post("4", "reddit", "Anyone else stuck at 99% syncing since 1.8? Reinstalling didn't help.", "u/sample_notes", "2026-11-22"),
      post("5", "hackernews", "I like it, but sync has been unreliable for me since the last release.", "sampleuser", "2026-11-20"),
      post("6", "reddit", "Sync bar sits at 99% on my laptop and never finishes", "u/example_user", "2026-11-18"),
    ],
  },
];

function Issues() {
  return (
    <div className="grid gap-5">
      <div className="flex items-end justify-between">
        <div className="grid gap-2">
          <h1 className="text-[44px] font-medium leading-[1.05] tracking-[-0.035em]">Issues</h1>
          <p className="text-[14px] text-muted-foreground">
            <span className="text-foreground">23 open issues</span> · <span className="text-signal">2 critical</span> · 5 high · 4 getting worse
          </p>
        </div>
        <div className="flex gap-2">
          <span className="flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground"><Sparkles className="size-4" />Open top issue</span>
          <span className="panel flex h-11 items-center gap-2 rounded-full px-5 text-[14px]"><Bug className="size-4" />Bug reports</span>
        </div>
      </div>
      <ul className="grid gap-3">
        {ISSUES.map((c, i) => (
          <li key={c.title}>
            <article className="panel relative grid gap-4 overflow-hidden rounded-xl border-signal/25 p-6 text-[13px]">
              <span className="pointer-events-none absolute -left-20 -top-20 size-48 rounded-full bg-signal/15 blur-3xl" />
              <span className="absolute inset-y-6 left-0 w-[3px] rounded-r-full bg-signal" style={{ boxShadow: "var(--signal-glow)", opacity: i ? 0.6 : 1 }} />
              <div className="relative flex items-start gap-4">
                <div className="grid min-w-0 flex-1 gap-2">
                  <div className="flex items-center gap-2">
                    <IssueKind category={c.category} fallback="Bug" />
                    <Badge tone={PRIORITY_TONE[c.priority]}>Priority: {c.priority}</Badge>
                    <Badge tone="neutral">{TREND_LABEL[c.trend]}</Badge>
                  </div>
                  <h3 className="text-[19px] font-medium leading-snug tracking-[-0.015em]">{c.title}</h3>
                </div>
                <div className="grid justify-items-end gap-0.5">
                  <span className="text-[34px] font-semibold leading-none tracking-[-0.04em] text-signal">{c.people}</span>
                  <span className="text-[11px] text-muted-foreground">people</span>
                </div>
              </div>
              <p className="relative text-[12px] text-muted-foreground">
                <span className="font-medium text-foreground">{c.reports}</span> independent reports from {c.people} people on {c.on.map(nameOf).join(", ")} · since {c.since}, latest {c.latest} · mostly negative · grouped by AI, {c.sure}% sure
              </p>
              <ul className="relative grid grid-cols-3 gap-2">{c.posts.map((m) => <Evidence key={m.id} m={m} />)}</ul>
              <div className="relative flex items-center gap-2 border-t border-foreground/[0.06] pt-4">
                <span className={`flex h-9 items-center gap-2 rounded-full px-4 ${i ? "panel" : "bg-primary font-medium text-primary-foreground"}`}><Bot className="size-4" />Investigate</span>
              </div>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}

const YOU = [40, 44, 41, 52, 49, 55, 61, 58, 63, 70, 66, 74, 71, 79, 92, 118, 104, 88, 84, 86, 90, 95, 92, 99, 104, 101, 110, 114, 109, 109];
const RIVAL = [52, 50, 55, 49, 53, 51, 58, 54, 60, 57, 52, 59, 56, 50, 58, 55, 59, 51, 57, 54, 56, 59, 55, 53, 57, 54, 52, 56, 53, 51];
const DOCS = [38, 36, 41, 39, 44, 40, 37, 42, 45, 39, 41, 43, 38, 40, 44, 41, 39, 46, 42, 38, 40, 37, 43, 41, 39, 42, 44, 38, 40, 41];
const ROWS = YOU.map((v, i) => ({ day: new Date(Date.UTC(2026, 9, 24 + i)).toISOString().slice(0, 10), you: v, rival: RIVAL[i]!, docs: DOCS[i]! }));
const total = (v: number[]) => v.reduce((a, b) => a + b, 0);
const all = total(YOU) + total(RIVAL) + total(DOCS);
const WHO = [
  { id: "you", name: "Acme Notes", you: true, color: "var(--signal)", n: total(YOU), neg: 18, pos: 41 },
  { id: "rival", name: "Rival Notes", color: "var(--entity-2)", n: total(RIVAL), neg: 31, pos: 29 },
  { id: "docs", name: "Sample Docs", color: "var(--entity-4)", n: total(DOCS), neg: 22, pos: 35 },
];
const share = (n: number) => Math.round((n / all) * 100);
const net = (w: { pos: number; neg: number }) => `${w.pos - w.neg > 0 ? "+" : ""}${w.pos - w.neg}`;

function Panel({ title, icon: Icon, className = "", children }: { title: string; icon: typeof Users; className?: string; children: React.ReactNode }) {
  return (
    <section className={`panel flex min-w-0 flex-col gap-4 rounded-xl p-5 ${className}`}>
      <h2 className="flex items-center gap-2 text-[13px] text-muted-foreground"><Icon className="size-3.5" />{title}</h2>
      {children}
    </section>
  );
}

function Competitors() {
  const tiles = [["Your share of voice", `${share(WHO[0]!.n)}%`, ""], ["Leader", "You", `Next: Rival Notes ${share(WHO[1]!.n)}%`], ["Your mentions", WHO[0]!.n.toLocaleString("en-US"), ""], ["Your net sentiment", net(WHO[0]!), "2 competitors"]];
  return (
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <h1 className="text-[44px] font-medium leading-[1.05] tracking-[-0.035em]">Competitors</h1>
        <p className="text-[14px] text-muted-foreground">Acme Notes · last 30 days</p>
      </div>
      <div className="grid grid-cols-4 gap-3">
        {tiles.map(([label, value, sub], i) => (
          <div key={label} className="panel grid content-start gap-2 rounded-xl p-4">
            <span className="text-[12px] text-muted-foreground">{label}</span>
            <span className={`text-[28px] font-semibold leading-none tracking-[-0.035em] ${i ? "" : "text-signal"}`}>{value}</span>
            {sub && <span className="text-[12px] text-muted-foreground">{sub}</span>}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-12 gap-4">
        <Panel title="Share of voice" icon={Users} className="col-span-5">
          <ul className="grid gap-5">
            {WHO.map((w) => (
              <li key={w.id} className="grid gap-2 text-[13px]">
                <span className="flex justify-between"><span className="flex items-center gap-2 font-medium"><i className="size-2.5 rounded-full" style={{ background: w.color }} />{w.name}{w.you && <span className="text-[12px] font-normal text-muted-foreground">(you)</span>}</span>
                  <span><span className="text-muted-foreground">{w.n.toLocaleString("en-US")} mentions</span><b className="ml-3 font-semibold">{share(w.n)}%</b></span></span>
                <span className="block h-2 overflow-hidden rounded-full bg-foreground/[0.06]"><span className="block h-full rounded-full" style={{ width: `${(w.n / WHO[0]!.n) * 100}%`, background: w.color }} /></span>
              </li>
            ))}
          </ul>
          <p className="mt-auto text-[12px] text-muted-foreground">15 platforms compared</p>
        </Panel>
        <Panel title="Mentions per day" icon={BarChart3} className="col-span-7"><VolumeChart rows={ROWS} entities={WHO.map(({ id, name, color, you }) => ({ id, name, color, you }))} /></Panel>
      </div>
      <Panel title="Sentiment" icon={Smile}>
        <ul className="grid grid-cols-3 gap-8">
          {WHO.map((w) => (
            <li key={w.id} className="grid gap-2 text-[13px]">
              <span className="flex items-center justify-between"><span className="flex items-center gap-2 font-medium"><i className="size-2.5 rounded-full" style={{ background: w.color }} />{w.name}</span>
                <span><span className="mr-1.5 text-[11px] text-muted-foreground">net</span><b className={`text-[16px] font-semibold ${w.pos < w.neg ? "text-signal" : ""}`}>{net(w)}</b></span></span>
              <span className="flex h-2 gap-0.5"><span className="rounded-full bg-signal" style={{ width: `${w.neg}%` }} /><span className="rounded-full bg-foreground/20" style={{ width: `${100 - w.neg - w.pos}%` }} /><span className="rounded-full bg-foreground/75" style={{ width: `${w.pos}%` }} /></span>
            </li>
          ))}
        </ul>
        <p className="flex gap-4 text-[12px] text-muted-foreground">{[["Negative", "bg-signal"], ["Neutral", "bg-foreground/20"], ["Positive", "bg-foreground/75"]].map(([t, c]) => <span key={t} className="flex items-center gap-1.5"><i className={`size-2 rounded-full ${c}`} />{t}</span>)}</p>
      </Panel>
    </div>
  );
}
