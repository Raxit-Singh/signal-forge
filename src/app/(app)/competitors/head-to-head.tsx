import { ArrowUpRight, Scale, ThumbsDown, ThumbsUp } from "lucide-react";
import type { HeadToHead, Theme } from "@/lib/analytics/competitors";
import { BrandLogo } from "@/components/brand-logo";
import { formatCount } from "@/lib/format";

type Who = { id: string; name: string; color: string; you: boolean };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Share of each product's own classified mentions per topic, side by side. */
export function HeadToHeadSection({ head, who }: { head: HeadToHead; who: Who[] }) {
  return (
    <section className="panel rise flex h-full min-w-0 flex-col gap-4 rounded-xl p-5" style={{ ["--d" as string]: "300ms" }} aria-label="Head to head">
      <h2 className="flex items-center gap-2 text-[13px] text-muted-foreground"><Scale className="size-3.5" aria-hidden />Head to head</h2>
      <div className="-mx-5 overflow-x-auto" data-testid="head-to-head">
        <table className="w-full min-w-[480px] text-[13px]">
          <thead>
            <tr className="border-y border-foreground/[0.06] text-left text-[12px] text-muted-foreground">
              <th scope="col" className="px-5 py-2.5 font-normal">Topic</th>
              {who.map((w) => (
                <th key={w.id} scope="col" className="px-4 py-2.5 text-right font-medium text-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: w.color }} aria-hidden />{w.name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {head.rows.map((r) => (
              <tr key={r.key} className="border-b border-foreground/[0.04] last:border-0">
                <th scope="row" className="px-5 py-2.5 text-left font-normal text-muted-foreground">{r.label}</th>
                {r.cells.map((c) => {
                  const best = r.best === c.id, worst = r.worst === c.id;
                  return (
                    <td key={c.id} className="px-4 py-2.5 text-right tabular-nums" title={`${formatCount(c.count)} mentions`}>
                      {c.share === null ? <span className="text-muted-foreground">–</span> : (
                        <span className={`inline-flex min-w-12 justify-center rounded-full px-2 py-0.5 ${best ? "bg-foreground/[0.08] font-semibold" : worst ? "bg-signal/15 font-semibold text-signal" : ""}`}>
                          {pct(c.share)}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** What each product is praised and criticised for, with one real mention each. */
export function ThemesSection({ head, who }: { head: HeadToHead; who: Who[] }) {
  const byId = new Map(who.map((w) => [w.id, w]));
  return (
    <ul className={`grid gap-4 md:grid-cols-2 ${head.themes.length === 3 ? "lg:grid-cols-3" : "xl:grid-cols-3"}`} aria-label="Praised and criticised for">
      {head.themes.map((t, i) => {
        const w = byId.get(t.id);
        if (!w) return null;
        return (
          <li key={t.id} className="panel rise grid content-start gap-4 rounded-xl p-5 text-[13px]" style={{ ["--d" as string]: `${340 + i * 40}ms` }}>
            <span className="flex items-center gap-2 text-[15px] font-medium">
              <span className="size-2.5 rounded-full" style={{ background: w.color }} aria-hidden />{w.name}
              {w.you && <span className="text-[12px] font-normal text-muted-foreground">(you)</span>}
            </span>
            <Themes title="Praised for" icon={<ThumbsUp className="size-3.5" aria-hidden />} themes={t.praised} />
            <Themes title="Criticised for" icon={<ThumbsDown className="size-3.5" aria-hidden />} themes={t.criticised} negative />
          </li>
        );
      })}
    </ul>
  );
}

function Themes({ title, icon, themes, negative }: { title: string; icon: React.ReactNode; themes: Theme[]; negative?: boolean }) {
  return (
    <div className="grid gap-2">
      <span className={`flex items-center gap-1.5 text-[12px] ${negative ? "text-signal" : "text-muted-foreground"}`}>{icon}{title}</span>
      {themes.length === 0 ? <p className="text-[12px] text-muted-foreground">–</p> : (
        <ol className="grid gap-2.5">
          {themes.map((th) => (
            <li key={th.area} className="grid gap-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{cap(th.area)}</span>
                <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{formatCount(th.count)}</span>
              </span>
              {th.example && (
                <a href={th.example.url ?? undefined} target="_blank" rel="noreferrer"
                  className="group flex items-start gap-1.5 text-[12px] leading-snug text-muted-foreground hover:text-foreground">
                  <BrandLogo source={th.example.source} variant="brand" size={12} />
                  <span className="line-clamp-2">&ldquo;{th.example.text}&rdquo;</span>
                  {th.example.url && <ArrowUpRight className="mt-0.5 size-3 shrink-0 opacity-0 group-hover:opacity-100" aria-hidden />}
                </a>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
