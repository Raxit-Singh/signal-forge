import { createAdminClient } from "@/lib/supabase/admin";
import { isBot, parseHit } from "@/lib/traffic";

// Adds one to a daily visit total (src/lib/traffic.ts). Answers the same whatever happens, and stores nothing about the
// visitor. Only the live site counts: development and previews share its database.
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (process.env.VERCEL_ENV !== "production" || isBot(req.headers.get("user-agent"))) return done();
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done();
  const text = await req.text().catch(() => "");
  if (text.length > 500) return done();
  let body: unknown = null;
  try { body = JSON.parse(text); } catch { return done(); }
  const hit = parseHit(body);
  if (!hit) return done();
  try {
    const admin = createAdminClient();
    const { data: wait, error } = await admin.rpc("svc_take_tokens", { p_key: "site-hit", p_cost: 1, p_capacity: 300, p_refill_per_sec: 10 });
    if (error || Number(wait) > 0) return done();
    await admin.rpc("svc_count_hit", { p_event: hit.event, p_path: hit.path, p_source: hit.source });
  } catch {
    // A missed count is never worth an error.
  }
  return done();
}
