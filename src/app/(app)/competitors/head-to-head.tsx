import { ArrowUpRight, ThumbsDown, ThumbsUp } from "lucide-react";
import type { HeadToHead, Theme } from "@/lib/analytics/competitors";
import { MIN_CLASSIFIED_FOR_SENTIMENT } from "@/lib/analytics/competitors";
import { BrandLogo } from "@/components/brand-logo";
import { formatCount } from "@/lib/format";

type Who = { id: string; name: string; color: string; you: boolean };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * What people say about each product, side by side: the share of its own classified mentions in each
 * kind (so a product talked about ten times as much is still compared fairly), and the areas it is
 * praised and criticised for with a real mention to read.
 */
export function HeadToHeadSection({ head, who }: { head: HeadToHead; who: Who[] }) {
  const byId = new Map(who.map((w) => [w.id, w]));
  const classified = new Map(head.themes.map((t) => [t.id, t.classified]));
  return (
    <section className="grid gap-4" aria-labelledby="head-to-head">
      <div className="grid gap-1">
        <h2 id="head-to-head" className="text-[24px] font-medium tracking-[-0.03em]">Head to head</h2>
        <p className="max-w-[80ch] text-[12px] text-muted-foreground">
          Each cell is the share of that product&rsquo;s own classified mentions, so products with more mentions are still compared fairly.
          Best and worst are marked when a product has at least {MIN_CLASSIFIED_FOR_SENTIMENT} classified mentions.
        </p>
      </div>

      <div className="panel overflow-x-auto rounded-xl" data-testid="head-to-head">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead>
            <tr className="border-b border-foreground/[0.06] text-left">
              <th scope="col" className="px-5 py-3 font-normal text-muted-foreground">What people say</th>
              {who.map((w) => (
                <th key={w.id} scope="col" className="px-4 py-3 text-right font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: w.color }} aria-hidden />{w.name}
                    {w.you && <span className="font-normal text-muted-foreground">(you)</span>}
                  </span>
                  <span className="block text-[11px] font-normal text-muted-foreground">{formatCount(classified.get(w.id) ?? 0)} classified</span>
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
                    <td key={c.id} className="px-4 py-2.5 text-right tabular-nums">
                      {c.share === null ? <span className="text-muted-foreground">–</span> : (
                        <span className="inline-flex items-baseline gap-1.5">
                          {best && <span className="rounded-full bg-foreground/[0.08] px-1.5 text-[10px] font-medium uppercase tracking-wide">Best</span>}
                          {worst && <span className="rounded-full bg-signal/15 px-1.5 text-[10px] font-medium uppercase tracking-wide text-signal">Worst</span>}
                          <span className={best ? "font-semibold" : worst ? "font-semibold text-signal" : ""}>{pct(c.share)}</span>
                          <span className="text-[11px] text-muted-foreground">{formatCount(c.count)}</span>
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

      <ul className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3" aria-label="What each product is praised and criticised for">
        {head.themes.map((t) => {
          const w = byId.get(t.id);
          if (!w) return null;
          return (
            <li key={t.id} className="panel grid content-start gap-4 rounded-xl p-5 text-[13px]">
              <span className="flex items-center gap-2 text-[15px] font-medium">
                <span className="size-2.5 rounded-full" style={{ background: w.color }} aria-hidden />{w.name}
                {w.you && <span className="text-[12px] font-normal text-muted-foreground">(you)</span>}
              </span>
              <Themes title="Praised for" icon={<ThumbsUp className="size-3.5" aria-hidden />} themes={t.praised} empty="No praise with a clear topic yet." />
              <Themes title="Criticised for" icon={<ThumbsDown className="size-3.5" aria-hidden />} themes={t.criticised} empty="No criticism with a clear topic yet." negative />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Themes({ title, icon, themes, empty, negative }: { title: string; icon: React.ReactNode; themes: Theme[]; empty: string; negative?: boolean }) {
  return (
    <div className="grid gap-2">
      <span className={`flex items-center gap-1.5 text-[12px] ${negative ? "text-signal" : "text-muted-foreground"}`}>{icon}{title}</span>
      {themes.length === 0 ? <p className="text-[12px] text-muted-foreground">{empty}</p> : (
        <ol className="grid gap-2.5">
          {themes.map((th) => (
            <li key={th.area} className="grid gap-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{cap(th.area)}</span>
                <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{formatCount(th.count)} mention{th.count === 1 ? "" : "s"}</span>
              </span>
              {th.example && (
                th.example.url ? (
                  <a href={th.example.url} target="_blank" rel="noreferrer"
                    className="group flex items-start gap-1.5 text-[12px] leading-snug text-muted-foreground hover:text-foreground">
                    <BrandLogo source={th.example.source} variant="brand" size={12} />
                    <span className="line-clamp-2">&ldquo;{th.example.text}&rdquo;</span>
                    <ArrowUpRight className="mt-0.5 size-3 shrink-0 opacity-0 group-hover:opacity-100" aria-hidden />
                  </a>
                ) : (
                  <span className="flex items-start gap-1.5 text-[12px] leading-snug text-muted-foreground">
                    <BrandLogo source={th.example.source} variant="brand" size={12} /><span className="line-clamp-2">&ldquo;{th.example.text}&rdquo;</span>
                  </span>
                )
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
