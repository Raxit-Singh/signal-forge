// Historical backfill planning (pure): which searches a historical request runs,
// how far back each source can reach, and a run's overall status.

import { collectionProfile, historySupport, type CollectionProfile } from "./collection-profile.ts";
import { isPublicSource } from "./registry.ts";
import type { Gap } from "./resume.ts";
import type { PublicSourceId, SourceAdapter } from "./types.ts";

export type TaskStatus = "queued" | "searching" | "partial" | "paused" | "completed" | "unavailable";
export type RunStatus = TaskStatus | "canceled";

export type TaskCursor = Gap;

/** Overall status of a run from its tasks. */
export function runStatus(tasks: Array<{ status: TaskStatus }>): RunStatus {
  if (tasks.length === 0) return "unavailable";
  if (tasks.some((t) => t.status === "searching" || t.status === "queued")) return "searching";
  if (tasks.some((t) => t.status === "paused")) return "paused";
  if (tasks.every((t) => t.status === "unavailable")) return "unavailable";
  return tasks.some((t) => t.status === "partial" || t.status === "unavailable") ? "partial" : "completed";
}

export interface PlannedTask {
  query_id: string;
  platform: PublicSourceId;
  stream: string;
  status: TaskStatus;
  supported_since: string | null;
  cursor: TaskCursor | null;
  note: string | null;
}

const DAY = 86_400_000;
/** Most parallel slices one search of a history run is split into. */
export const MAX_HISTORY_SLICES = 8;
/** Windows up to this many days run as one task; longer ones are split. */
const SPLIT_ABOVE_DAYS = 14;
/** Shortest slice, so a long run isn't split into many tiny searches. */
const MIN_SLICE_DAYS = 7;

/**
 * After a task's first job, the part still to read split into parallel tasks: `keep` stays with
 * the task, each sibling becomes a new task of the same search. Only when that job showed there
 * is more (a gap), so a quiet search never pays for empty parallel searches.
 *   * date-range sources: the gap's period in date slices (historySlices);
 *   * page-resumed sources: the remaining pages in bands, each ending at `endPage`.
 * Sources that read everything reachable in one job have no gap and nothing to split.
 */
export function fanOut(profile: CollectionProfile, gap: TaskCursor, previous: TaskCursor | null): { keep: TaskCursor; siblings: TaskCursor[] } | null {
  if (previous?.split) return null;
  if (profile.resume === "range") {
    const sl = historySlices(new Date(gap.since), new Date(gap.until));
    if (sl.length < 2) return null;
    const c = (w: { since: Date; until: Date }): TaskCursor => ({ since: w.since.toISOString(), until: w.until.toISOString(), split: true });
    return { keep: { ...c(sl[0]!), stalls: gap.stalls ?? 0 }, siblings: sl.slice(1).map(c) };
  }
  if (profile.resume === "page" && profile.providerMaxPages !== null && gap.page && !gap.endPage) {
    const max = profile.providerMaxPages;
    const remaining = max - gap.page + 1;
    if (remaining <= profile.maxPagesPerJob) return null;
    const per = Math.max(profile.maxPagesPerJob, Math.ceil(remaining / MAX_HISTORY_SLICES));
    const bands: TaskCursor[] = [];
    for (let p = gap.page; p <= max; p += per) bands.push({ since: gap.since, until: gap.until, page: p, endPage: Math.min(max, p + per - 1), split: true });
    if (bands.length < 2) return null;
    return { keep: { ...bands[0]!, stalls: gap.stalls ?? 0 }, siblings: bands.slice(1) };
  }
  return null;
}

/**
 * A long history window as consecutive slices that are searched in parallel, newest first.
 * Each slice walks back on its own, so a 90-day window no longer waits for one search to page
 * through every newer post first. Cuts fall on UTC midnight (X and Facebook filter by whole
 * days) and a slice ends 1 ms before the next one starts, so whole-day searches don't overlap.
 */
export function historySlices(since: Date, until: Date): Array<{ since: Date; until: Date }> {
  const days = (until.getTime() - since.getTime()) / DAY;
  if (days <= SPLIT_ABOVE_DAYS) return [{ since, until }];
  const n = Math.min(MAX_HISTORY_SLICES, Math.ceil(days / MIN_SLICE_DAYS));
  const step = Math.ceil(days / n) * DAY;
  const firstDay = Math.floor(since.getTime() / DAY) * DAY;
  const cuts: number[] = [];
  for (let k = 1; k < n; k++) {
    const c = firstDay + k * step;
    if (c > since.getTime() && c < until.getTime()) cuts.push(c);
  }
  const starts = [since.getTime(), ...cuts];
  const out = starts.map((st, i) => ({ since: new Date(st), until: new Date(i + 1 < starts.length ? starts[i + 1]! - 1 : until.getTime()) }));
  return out.reverse();
}

/**
 * One task per enabled query group, bounded by what each source can search back to. A task
 * whose first job shows there is more to read fans out into parallel tasks (fanOut).
 */
export function planBackfillTasks(
  queries: Array<{ id: string; provider: string; stream: string }>,
  range: { start: Date; end: Date },
  adapters: Record<PublicSourceId, SourceAdapter>,
  opts: { now: Date; paidEnabled: boolean },
): PlannedTask[] {
  const out: PlannedTask[] = [];
  for (const q of queries) {
    if (!isPublicSource(q.provider)) continue;
    const a = adapters[q.provider];
    const profile = collectionProfile(q.provider, q.stream);
    const support = historySupport(profile, range.start, opts.now);
    const base = { query_id: q.id, platform: q.provider, stream: q.stream };
    const setup = a.configured();
    if (!setup.ok) {
      out.push({ ...base, status: "unavailable", supported_since: null, cursor: null, note: `Not available on this server: ${setup.reason}` });
      continue;
    }
    if (support.supportedSince >= range.end) {
      out.push({ ...base, status: "unavailable", supported_since: support.supportedSince.toISOString(), cursor: null, note: support.note });
      continue;
    }
    const cursor: TaskCursor = { since: support.supportedSince.toISOString(), until: range.end.toISOString() };
    const supported_since = support.supportedSince > range.start ? support.supportedSince.toISOString() : null;
    if (a.paid && !opts.paidEnabled) out.push({ ...base, status: "paused", supported_since, cursor, note: "Waiting: paid sources are switched off on this server." });
    else out.push({ ...base, status: "queued", cursor, supported_since, note: support.full ? null : support.note });
  }
  return out;
}

export const FINISHED: TaskStatus[] = ["completed", "partial", "unavailable"];

/**
 * Share of a platform's period already searched, from what its unfinished tasks still have to
 * read. Only for date-range sources: a page-resumed task's cursor keeps the whole window until
 * it ends, so it would always read as 0%.
 */
export function rangeProgress(tasks: Array<{ platform: string; stream: string; status: TaskStatus; cursor: { since?: string; until?: string } | null }>, queries: number, from: number, to: number): number | null {
  if (tasks.some((t) => collectionProfile(t.platform, t.stream).resume !== "range")) return null;
  const total = queries * (to - from);
  if (!(total > 0)) return null;
  let left = 0;
  for (const t of tasks) {
    if (FINISHED.includes(t.status) || !t.cursor?.since || !t.cursor.until) continue;
    left += Math.max(0, new Date(t.cursor.until).getTime() - new Date(t.cursor.since).getTime());
  }
  return Math.min(1, Math.max(0, 1 - left / total));
}
