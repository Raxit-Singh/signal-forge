import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/domain/urls";
import { isOAuthProvider, noticeForAuthError } from "@/lib/auth/flow";
import { hasEarlyAccess } from "@/lib/early-access";
import { createAdminClient } from "@/lib/supabase/admin";

// OAuth (Google, GitHub, X) PKCE callback. The code verifier lives in an
// httpOnly cookie set by @supabase/ssr when the flow started, which also binds
// the callback to the browser that initiated it (state/CSRF protection is
// handled by Supabase Auth). Supabase links a provider to an existing account
// only when both email addresses are verified; otherwise it is a separate
// account. Heardex never merges accounts itself.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next"), "/onboarding");
  const p = searchParams.get("provider");
  const provider = isOAuthProvider(p) ? `&provider=${p}` : "";
  const fail = (key: string) => NextResponse.redirect(`${origin}/login?error=${key}${provider}`);

  if (searchParams.get("error") || searchParams.get("error_code")) {
    return fail(noticeForAuthError({
      error: searchParams.get("error"), code: searchParams.get("error_code"), description: searchParams.get("error_description"),
    }, "oauth"));
  }
  if (!code) return fail("missing_code");

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error(`[oauthCallback] ${error.code ?? error.status}`);
    return fail(noticeForAuthError({ code: error.code, description: error.message }, "oauth"));
  }

  // Private testing: Supabase creates the account before Heardex sees it, so someone signing in with Google, GitHub or X
  // who isn't on the early-access list is signed out at once, and the empty account they just made is deleted.
  const { data: { user } } = await supabase.auth.getUser();
  if (user && !hasEarlyAccess(user.email)) {
    await supabase.auth.signOut();
    await removeIfEmpty(user.id);
    return NextResponse.redirect(`${origin}/early-access`);
  }
  // Onboarding sends accounts that already finished it on to the dashboard.
  return NextResponse.redirect(`${origin}${next}`);
}

/** Deletes an account only when it belongs to no workspace, so an account that was let in earlier keeps its data. */
async function removeIfEmpty(userId: string) {
  try {
    const admin = createAdminClient();
    const { count, error } = await admin.from("workspace_members").select("user_id", { count: "exact", head: true }).eq("user_id", userId);
    if (error || (count ?? 0) > 0) return;
    const { error: delErr } = await admin.auth.admin.deleteUser(userId);
    if (delErr) console.error(`[oauthCallback] couldn't remove a non-listed account (${delErr.status ?? "error"})`);
  } catch (e) {
    console.error("[oauthCallback] couldn't remove a non-listed account", e instanceof Error ? e.message : e);
  }
}
