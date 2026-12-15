import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireWorkspace } from "@/lib/server/session";
import { isStaff } from "@/lib/server/staff";
import { formatCount } from "@/lib/format";
import { PageHeader } from "@/components/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";

// The title is only given to staff, so the page's existence isn't revealed to anyone else.
export async function generateMetadata(): Promise<Metadata> {
  return (await isStaff()) ? { title: "Traffic (staff)", robots: { index: false } } : { title: "Page not found", robots: { index: false } };
}
export const dynamic = "force-dynamic";

type Summary = {
  visits: number; views: number; signup_attempts: number; accounts: number;
  by_source: Array<{ source: string; visits: number; signups: number }>;
  by_page: Array<{ path: string; views: number }>;
  daily: Array<{ day: string; visits: number; accounts: number }>;
};

function Table({ label, head, rows }: { label: string; head: string[]; rows: Array<Array<string | number>> }) {
  if (!rows.length) return <p className="text-[13px] text-muted-foreground">No visits yet.</p>;
  return (
    <table className="w-full text-[13px]" aria-label={label}>
      <thead className="text-xs text-muted-foreground"><tr>{head.map((h, i) => <th key={h} scope="col" className={`py-1 font-medium ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
      <tbody className="divide-y">
        {rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={`py-1.5 ${i ? "text-right tabular" : "break-all"}`}>{typeof c === "number" ? formatCount(c) : c}</td>)}</tr>)}
      </tbody>
    </table>
  );
}

export default async function TrafficPage() {
  await requireWorkspace();
  if (!(await isStaff())) notFound(); // not a staff account: this page doesn't exist
  const { data, error } = await createAdminClient().rpc("svc_admin_traffic", { p_days: 30 });
  if (error) throw new Error(`traffic summary failed (${error.code ?? "db"})`);
  const s = data as Summary;
  const stats: Array<[string, number]> = [["Visits", s.visits], ["Page views", s.views], ["Sign-ups started", s.signup_attempts], ["New accounts", s.accounts]];
  const days = s.daily.filter((d) => d.visits > 0 || d.accounts > 0).reverse();

  return (
    <>
      <PageHeader title="Traffic" description="Last 30 days" />
      <div className="grid gap-4">
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {stats.map(([label, value]) => (
            <Card key={label}>
              <CardContent className="grid gap-1 pt-5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-semibold tabular">{formatCount(value)}</dd>
              </CardContent>
            </Card>
          ))}
        </dl>
        <div className="grid items-start gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Where visits come from</CardTitle></CardHeader>
            <CardContent><Table label="Visits by source" head={["Source", "Visits", "Sign-ups started"]} rows={s.by_source.map((r) => [r.source, r.visits, r.signups])} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Pages</CardTitle></CardHeader>
            <CardContent><Table label="Views by page" head={["Page", "Views"]} rows={s.by_page.map((r) => [r.path, r.views])} /></CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader><CardTitle>Days</CardTitle></CardHeader>
          <CardContent><Table label="Visits by day" head={["Day", "Visits", "New accounts"]} rows={days.map((r) => [r.day, r.visits, r.accounts])} /></CardContent>
        </Card>
      </div>
    </>
  );
}
