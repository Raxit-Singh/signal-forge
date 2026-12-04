import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * A signed-out client with no cookies, for public data on pages that are built once and cached (the plans on the
 * home page). It sees only what row-level security shows an anonymous visitor.
 */
export function createPublicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
