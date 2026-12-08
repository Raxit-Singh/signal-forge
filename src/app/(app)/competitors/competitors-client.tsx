"use client";

import { Dialog as D } from "radix-ui";
import { Plus, X } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, SubmitButton, useFormAction } from "@/components/ui/form";
import { idle } from "@/lib/action-state";
import { addCompetitorAction, fetchCompetitorHistoryAction, removeCompetitorAction, updateCompetitorAction } from "@/app/actions/competitors";

const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };

export function VolumeChart({ rows, entities }: { rows: Array<Record<string, number | string>>; entities: Array<{ id: string; name: string; color: string; you?: boolean }> }) {
  return (
    <div className="grid gap-3">
      <div className="w-full min-w-0" style={{ height: 260 }} role="img" aria-label="Relevant mentions per day for the product and each competitor.">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid strokeDasharray="2 6" stroke="color-mix(in oklab, var(--foreground) 10%, transparent)" vertical={false} />
            <XAxis dataKey="day" tickFormatter={(d: string) => d.slice(5)} tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
            <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ stroke: "var(--border)" }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const r = payload[0]!.payload as Record<string, number | string>;
              return (
                <div className="grid gap-1 rounded-xl border bg-surface/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
                  <p className="font-medium">{r.day}</p>
                  {entities.map((e) => (
                    <p key={e.id} className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: e.color }} aria-hidden />{e.name}</span>
                      <span className="tabular">{r[e.id] ?? 0}</span>
                    </p>
                  ))}
                </div>
              );
            }} />
            {entities.map((e) => (
              <Line key={e.id} type="monotone" dataKey={e.id} name={e.name} stroke={e.color} strokeWidth={e.you ? 2.5 : 1.75} dot={false}
                style={e.you ? { filter: "drop-shadow(0 0 6px color-mix(in oklab, var(--signal) 60%, transparent))" } : undefined}
                activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground" aria-label="Legend">
        {entities.map((e) => (
          <li key={e.id} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full" style={{ background: e.color }} aria-hidden />{e.name}{e.you && " (you)"}</li>
        ))}
      </ul>
    </div>
  );
}

export function AddCompetitorDialog({ productId, disabledReason, keywordsLeft, mentionsLeft, historyDays }: {
  productId: string; disabledReason: string | null; keywordsLeft: number; mentionsLeft: number | null; historyDays: number;
}) {
  const [state, action] = useFormAction(addCompetitorAction, idle);
  const days = Math.min(30, historyDays);
  if (disabledReason) {
    return <span className="panel flex h-10 items-center rounded-full px-4 text-[13px] text-muted-foreground">{disabledReason}</span>;
  }
  return (
    <D.Root>
      <D.Trigger asChild>
        <Button className="h-10 rounded-full px-5"><Plus className="size-4" aria-hidden />Add competitor</Button>
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <D.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-3xl border bg-surface p-6 shadow-2xl outline-none sm:p-7">
          <D.Close className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground" aria-label="Close">
            <X className="size-4" aria-hidden />
          </D.Close>
          <D.Title className="text-[22px] font-medium tracking-[-0.03em]">Add competitor</D.Title>
          <D.Description className="mt-1 text-[13px] text-muted-foreground">{keywordsLeft} keyword{keywordsLeft === 1 ? "" : "s"} left</D.Description>
          <form action={action} className="mt-5 grid gap-4" data-testid="add-competitor">
            <input type="hidden" name="productId" value={productId} />
            <Field name="name" label="Competitor name" state={state} required maxLength={80} placeholder="Acme Analytics" />
            <Field name="websiteUrl" label="Website" state={state} optional type="url" placeholder="https://" />
            <Field name="keywords" label="Extra keywords" state={state} optional placeholder="acme.io, Acme app" hint="Up to 2" />
            {days > 0 && (
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-3.5 py-3 text-[13px]">
                <input type="checkbox" name="history" value="30d" defaultChecked className="size-4 accent-[var(--primary)]" />
                <span className="flex-1">Fetch the last {days} days</span>
                {mentionsLeft !== null && <span className="text-[12px] tabular-nums text-muted-foreground">{mentionsLeft.toLocaleString("en-US")} mentions left</span>}
              </label>
            )}
            <SubmitButton pendingLabel="Adding…" className="h-10 w-full">Add competitor</SubmitButton>
            <FormMessage state={state} />
          </form>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function CompetitorControls({ c, historyDays }: { c: { id: string; name: string; websiteUrl: string | null; keywords: string[]; enabled: boolean; hasHistory: boolean }; historyDays: number }) {
  const [historyState, fetchHistory] = useFormAction(fetchCompetitorHistoryAction, idle);
  const days = Math.min(30, historyDays);
  const [saveState, save] = useFormAction(updateCompetitorAction, idle);
  const [toggleState, toggle] = useFormAction(updateCompetitorAction, idle);
  const [removeState, remove] = useFormAction(removeCompetitorAction, idle);
  const extra = c.keywords.filter((k) => k.toLowerCase() !== c.name.toLowerCase());
  return (
    <div className="grid justify-items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-1">
        {c.enabled && !c.hasHistory && days > 0 && historyState.status !== "success" && (
          <form action={fetchHistory}>
            <input type="hidden" name="competitorId" value={c.id} />
            <SubmitButton size="sm" variant="ghost" pendingLabel="Starting…">Fetch {days} days</SubmitButton>
          </form>
        )}
        <form action={toggle}>
          <input type="hidden" name="competitorId" value={c.id} />
          <input type="hidden" name="name" value={c.name} />
          <input type="hidden" name="websiteUrl" value={c.websiteUrl ?? ""} />
          <input type="hidden" name="keywords" value={extra.join(", ")} />
          <input type="hidden" name="enabled" value={String(!c.enabled)} />
          <SubmitButton size="sm" variant="ghost" pendingLabel="Saving…">{c.enabled ? "Pause" : "Resume"}</SubmitButton>
        </form>
        <D.Root>
          <D.Trigger asChild><Button size="sm" variant="ghost">Edit</Button></D.Trigger>
          <D.Portal>
            <D.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
            <D.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-3xl border bg-surface p-6 shadow-2xl outline-none">
              <D.Close className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground" aria-label="Close">
                <X className="size-4" aria-hidden />
              </D.Close>
              <D.Title className="text-[20px] font-medium tracking-[-0.03em]">Edit {c.name}</D.Title>
              <D.Description className="sr-only">Name, website and extra keywords</D.Description>
              <form action={save} className="mt-5 grid gap-4">
                <input type="hidden" name="competitorId" value={c.id} />
                <input type="hidden" name="enabled" value={String(c.enabled)} />
                <Field name="name" label="Name" state={saveState} defaultValue={c.name} required maxLength={80} />
                <Field name="websiteUrl" label="Website" state={saveState} optional type="url" defaultValue={c.websiteUrl ?? ""} />
                <Field name="keywords" label="Extra keywords" state={saveState} optional defaultValue={extra.join(", ")} hint="Up to 2" />
                <SubmitButton pendingLabel="Saving…" className="h-10 w-full">Save</SubmitButton>
                <FormMessage state={saveState} />
              </form>
            </D.Content>
          </D.Portal>
        </D.Root>
        <form action={remove} onSubmit={(e) => {
          if (!window.confirm(`Remove ${c.name}? Its mentions are deleted.`)) e.preventDefault();
        }}>
          <input type="hidden" name="competitorId" value={c.id} />
          <SubmitButton size="sm" variant="ghost" pendingLabel="Removing…" className="text-signal hover:text-signal">Remove</SubmitButton>
        </form>
      </div>
      <FormMessage state={historyState} />
      <FormMessage state={toggleState} />
      <FormMessage state={removeState} />
    </div>
  );
}
