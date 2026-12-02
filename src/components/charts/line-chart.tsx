"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * One line per series over days, the same look for a week, a month or a quarter (bars changed shape with the
 * number of days). Thin 2px lines, a faint fill under the first series, three quiet grid lines, a crosshair and
 * tooltip on hover. Text stays in text colours; only the marks carry a series colour.
 */
export interface LineSeries { key: string; name: string; color: string }
export interface LinePoint { day: string; values: Record<string, number>; extra?: Array<[string, number]>; label?: string }

const W = 1000; // viewBox width; the svg stretches to its container
const PAD_TOP = 8;

function niceMax(n: number) {
  if (n <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(n));
  const f = n / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Over 45 days, days are added up into weeks so a quarter is as easy to read as a month. */
function weekly(points: LinePoint[]): LinePoint[] {
  if (points.length <= 45) return points;
  const out: LinePoint[] = [];
  for (let i = 0; i < points.length; i += 7) {
    const chunk = points.slice(i, i + 7);
    const values: Record<string, number> = {};
    const extra = new Map<string, number>();
    for (const p of chunk) {
      for (const [k, v] of Object.entries(p.values)) values[k] = (values[k] ?? 0) + v;
      for (const [k, v] of p.extra ?? []) extra.set(k, (extra.get(k) ?? 0) + v);
    }
    const head = chunk[0]!;
    out.push({ day: head.day, values, extra: [...extra], label: head.label ?? `Week of ${shortDay(head.day)}` });
  }
  return out;
}

export function LineChart({ points: daily, series, height = 180, label, className }: {
  points: LinePoint[]; series: LineSeries[]; height?: number; label: string; className?: string;
}) {
  const points = weekly(daily);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const gid = useId().replace(/:/g, "");
  const n = points.length;
  const max = niceMax(Math.max(0, ...points.flatMap((p) => series.map((s) => p.values[s.key] ?? 0))));
  const H = height;
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => PAD_TOP + (1 - v / max) * (H - PAD_TOP);
  // Smooth without overshoot: each segment's control points sit level with its ends, so the line never dips below zero.
  const path = (key: string) => points.map((p, i) => {
    const px = x(i), py = y(p.values[key] ?? 0);
    if (i === 0) return `M${px.toFixed(1)},${py.toFixed(1)}`;
    const qx = x(i - 1), qy = y(points[i - 1]!.values[key] ?? 0), mx = (qx + px) / 2;
    return `C${mx.toFixed(1)},${qy.toFixed(1)} ${mx.toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${py.toFixed(1)}`;
  }).join("");
  const first = series[0];
  const short = (p: LinePoint) => p.label ?? shortDay(p.day);
  const long = (p: LinePoint) => p.label ?? longDay(p.day);

  const onMove = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || n === 0) return;
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setHover(Math.round(f * (n - 1)));
  };

  if (n === 0) return <p className="grid place-content-center text-[13px] text-muted-foreground" style={{ height }}>Nothing in this period.</p>;
  const hp = hover === null ? null : points[hover]!;
  return (
    <div className={cn("grid gap-2", className)}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
        <div className="relative w-8 text-right text-[11px] tabular-nums text-muted-foreground/70" style={{ height }} aria-hidden>
          {[max, max / 2, 0].map((v, k) => (
            <span key={k} className="absolute right-0 -translate-y-1/2" style={{ top: y(v) }}>{Number.isInteger(v) ? v.toLocaleString("en-US") : v.toFixed(1)}</span>
          ))}
        </div>
        <div ref={box} className="relative" style={{ height }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={label}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <defs>
              <linearGradient id={`f${gid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={first?.color} stopOpacity="0.1" />
                <stop offset="1" stopColor={first?.color} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[max, max / 2, 0].map((v, k) => (
              <line key={k} x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="currentColor" className={k === 2 ? "text-foreground/15" : "text-foreground/[0.07]"} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {first && n > 1 && <path d={`${path(first.key)}L${x(n - 1)},${H}L${x(0)},${H}Z`} fill={`url(#f${gid})`} />}
            {[...series].reverse().map((s) => (
              <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="currentColor" className="text-foreground/25" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          </svg>
          {hp && series.map((s) => (
            <span key={s.key} className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background"
              style={{ left: `${(x(hover!) / W) * 100}%`, top: y(hp.values[s.key] ?? 0), background: s.color }} aria-hidden />
          ))}
          {hp && (
            <span className={cn("pointer-events-none absolute top-0 z-10 w-max rounded-lg border bg-surface/95 px-2.5 py-1.5 text-[11px] shadow-xl",
              hover! < n / 2 ? "ml-3" : "-ml-3 -translate-x-full")} style={{ left: `${(x(hover!) / W) * 100}%` }}>
              <span className="block text-muted-foreground">{long(hp)}</span>
              {series.map((s) => (
                <span key={s.key} className="flex items-center gap-1.5 tabular-nums">
                  <span className="size-1.5 rounded-full" style={{ background: s.color }} aria-hidden />{(hp.values[s.key] ?? 0).toLocaleString("en-US")} {s.name.toLowerCase()}
                </span>
              ))}
              {hp.extra?.map(([k, v]) => <span key={k} className="block tabular-nums text-muted-foreground">{v.toLocaleString("en-US")} {k}</span>)}
            </span>
          )}
        </div>
      </div>
      <div className="flex justify-between pl-10 text-[12px] text-muted-foreground/80">
        <span>{short(points[0]!)}</span>
        {n > 2 && <span>{short(points[Math.floor((n - 1) / 2)]!)}</span>}
        <span>{short(points[n - 1]!)}</span>
      </div>
    </div>
  );
}
