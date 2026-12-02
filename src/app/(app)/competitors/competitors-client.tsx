"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Field, FormMessage, SubmitButton, useFormAction } from "@/components/ui/form";
import { idle } from "@/lib/action-state";
import { addCompetitorAction, fetchCompetitorHistoryAction, removeCompetitorAction, updateCompetitorAction } from "@/app/actions/competitors";

const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };

export function VolumeChart({ rows, entities }: { rows: Array<Record<string, number | string>>; entities: Array<{ id: string; name: string; color: string; you?: boolean }> }) {
  return (
    <div className="grid gap-3">
      <div className="dots w-full min-w-0 rounded-xl" style={{ height: 280 }} role="img" aria-label="Relevant mentions per day for the product and each competitor, on sources monitored for all of them. A data table follows.">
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
      <details className="text-[12px]">
        <summary className="cursor-pointer text-muted-foreground/80 hover:text-foreground">Show as table</summary>
        <div className="mt-2 max-h-72 overflow-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Relevant mentions per day</caption>
            <thead className="text-muted-foreground">
              <tr><th scope="col" className="py-1 pr-2 font-medium">Day</th>{entities.map((e) => <th key={e.id} scope="col" className="py-1 pr-2 text-right font-medium">{e.name}</th>)}</tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={String(r.day)}><td className="py-1 pr-2">{r.day}</td>{entities.map((e) => <td key={e.id} className="py-1 pr-2 text-right tabular">{r[e.id] ?? 0}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export function AddCompetitorForm({ productId, disabledReason, keywordsLeft, mentionsLeft, historyDays }: {
  productId: string; disabledReason: string | null; keywordsLeft: number | null; mentionsLeft: number | null; historyDays: number;
}) {
  const [state, action] = useFormAction(addCompetitorAction, idle);
  const days = Math.min(30, historyDays);
  return (
    <form action={action} className="grid gap-4" data-testid="add-competitor">
      <div className="grid gap-1">
        <h3 className="text-[15px] font-medium">Add a competitor</h3>
        <p className="text-[12px] text-muted-foreground">
          Searched on the same sources as your product. Its name uses one of your plan&apos;s keywords, and each extra keyword one more
          {keywordsLeft !== null && <> · <span className="text-foreground">{keywordsLeft} keyword{keywordsLeft === 1 ? "" : "s"} left</span></>}.
        </p>
      </div>
      <input type="hidden" name="productId" value={productId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field name="name" label="Competitor name" state={state} required maxLength={80} placeholder="e.g. Acme Analytics" />
        <Field name="websiteUrl" label="Website" state={state} optional type="url" placeholder="https://" />
        <Field name="keywords" label="Extra keywords" state={state} optional placeholder="acme.io, Acme app" hint="Up to 2, comma-separated. The name is always searched." />
      </div>
      {days > 0 && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] p-3.5 text-[13px]">
          <input type="checkbox" name="history" value="30d" defaultChecked className="mt-0.5 size-4 accent-[var(--primary)]" />
          <span className="grid gap-0.5">
            <span className="font-medium">Also fetch the last {days} days</span>
            <span className="text-[12px] text-muted-foreground">
              Without this, the competitor starts from today and comparisons begin today. Fetched history uses your monthly mention allowance
              {mentionsLeft !== null && <> — <span className="text-foreground">{mentionsLeft.toLocaleString("en-US")} left this period</span></>}; the search pauses, keeping what it found, if it runs out.
            </span>
          </span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton size="sm" pendingLabel="Adding…" disabled={Boolean(disabledReason)}>Add competitor</SubmitButton>
        {disabledReason && <span className="text-xs text-muted-foreground">{disabledReason}</span>}
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function CompetitorControls({ c, historyDays }: { c: { id: string; name: string; websiteUrl: string | null; keywords: string[]; enabled: boolean; hasHistory: boolean }; historyDays: number }) {
  const [historyState, fetchHistory] = useFormAction(fetchCompetitorHistoryAction, idle);
  const days = Math.min(30, historyDays);
  const [saveState, save] = useFormAction(updateCompetitorAction, idle);
  const [toggleState, toggle] = useFormAction(updateCompetitorAction, idle);
  const [removeState, remove] = useFormAction(removeCompetitorAction, idle);
  const extra = c.keywords.filter((k) => k.toLowerCase() !== c.name.toLowerCase());
  const hidden = (enabled: boolean) => (
    <>
      <input type="hidden" name="competitorId" value={c.id} />
      <input type="hidden" name="name" value={c.name} />
      <input type="hidden" name="websiteUrl" value={c.websiteUrl ?? ""} />
      <input type="hidden" name="keywords" value={extra.join(", ")} />
      <input type="hidden" name="enabled" value={String(enabled)} />
    </>
  );
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <form action={toggle}>
          {hidden(!c.enabled)}
          <SubmitButton size="sm" variant="secondary" pendingLabel="Saving…">{c.enabled ? "Pause" : "Resume"}</SubmitButton>
        </form>
        {c.enabled && !c.hasHistory && days > 0 && historyState.status !== "success" && (
          <form action={fetchHistory}>
            <input type="hidden" name="competitorId" value={c.id} />
            <SubmitButton size="sm" variant="secondary" pendingLabel="Starting…">Fetch the last {days} days</SubmitButton>
          </form>
        )}
        <details className="group">
          <summary className="press flex h-8 cursor-pointer list-none items-center rounded-full px-3 text-[12px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground">Edit</summary>
          <form action={save} className="mt-2 grid gap-2 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] p-4">
            <input type="hidden" name="competitorId" value={c.id} />
            <input type="hidden" name="enabled" value={String(c.enabled)} />
            <Field name="name" label="Name" state={saveState} defaultValue={c.name} required maxLength={80} />
            <Field name="websiteUrl" label="Website" state={saveState} optional type="url" defaultValue={c.websiteUrl ?? ""} />
            <Field name="keywords" label="Extra keywords" state={saveState} optional defaultValue={extra.join(", ")} hint="Up to 2, comma-separated." />
            <SubmitButton size="sm" pendingLabel="Saving…">Save</SubmitButton>
            <FormMessage state={saveState} />
          </form>
        </details>
        <form action={remove} onSubmit={(e) => {
          if (!window.confirm(`Remove ${c.name}? Its collected mentions are deleted.`)) e.preventDefault();
        }}>
          <input type="hidden" name="competitorId" value={c.id} />
          <SubmitButton size="sm" variant="ghost" pendingLabel="Removing…">Remove</SubmitButton>
        </form>
      </div>
      <FormMessage state={historyState} />
      <FormMessage state={toggleState} />
      <FormMessage state={removeState} />
    </div>
  );
}
