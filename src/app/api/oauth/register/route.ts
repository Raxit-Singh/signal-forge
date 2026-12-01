import { validateRegistration } from "@/lib/agent/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { registerClient } from "@/lib/server/agent/oauth-store";
import { json } from "@/lib/server/agent/http";
import { createHash } from "node:crypto";

// RFC 7591 Dynamic Client Registration (public clients; supported apps' callbacks only).
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const v = validateRegistration(body);
  if (!v.ok) return json(v.err, 400);
  const admin = createAdminClient();
  // Open registration, so it's rate limited: per caller (hashed address, never stored as is) and overall.
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
  const ipKey = createHash("sha256").update(ip).digest("hex").slice(0, 32);
  for (const b of [{ key: `oauth-register:ip:${ipKey}`, capacity: 5, perHour: 20 }, { key: "oauth-register:all", capacity: 30, perHour: 300 }]) {
    const { data: wait, error } = await admin.rpc("svc_take_tokens", { p_key: b.key, p_cost: 1, p_capacity: b.capacity, p_refill_per_sec: b.perHour / 3600 });
    if (error) return json({ error: "temporarily_unavailable" }, 503);
    if (Number(wait) > 0) return json({ error: "too_many_requests", error_description: "Too many client registrations. Try again later." }, 429);
  }
  const clientId = await registerClient(admin, v.name, v.redirectUris);
  return json({
    client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: v.name, redirect_uris: v.redirectUris,
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
  }, 201);
}
