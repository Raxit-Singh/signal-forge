import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { planFromRow, effectivePlanId, grantIsActive, usageFromRpc, type InternalGrant, type Plan, type PlanRow, type SubscriptionStatus, type WorkspaceUsage } from "@/lib/domain/plans";

export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";
const RANK: Record<WorkspaceRole, number> = { owner: 40, admin: 30, member: 20, viewer: 10 };

export const WORKSPACE_COOKIE = "sf_ws";
export const PRODUCT_COOKIE = "sf_product";

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  onboardingCompletedAt: string | null;
}

export interface ProductSummary {
  id: string;
  name: string;
  websiteUrl: string | null;
  onboardingStep: number;
}

/** Verified user (validated against Supabase Auth, not just the cookie). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

export const getWorkspaces = cache(async (): Promise<WorkspaceSummary[]> => {
  const user = await getUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    // FK hint: notification_preferences also links these two tables, which makes a bare embed ambiguous.
    .select("role, workspaces!workspace_members_workspace_id_fkey!inner(id, name, slug, onboarding_completed_at)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load workspaces: ${error.message}`);
  return (data ?? []).map((row) => {
    const ws = row.workspaces as unknown as { id: string; name: string; slug: string; onboarding_completed_at: string | null };
    return {
      id: ws.id,
      name: ws.name,
      slug: ws.slug,
      role: row.role as WorkspaceRole,
      onboardingCompletedAt: ws.onboarding_completed_at,
    };
  });
});

/** The workspace the user is working in. Cookie is a hint only; membership is re-checked. */
export const getActiveWorkspace = cache(async (): Promise<WorkspaceSummary | null> => {
  const workspaces = await getWorkspaces();
  if (workspaces.length === 0) return null;
  const cookieStore = await cookies();
  const wanted = cookieStore.get(WORKSPACE_COOKIE)?.value;
  const byCookie = workspaces.find((w) => w.id === wanted);
  if (byCookie) return byCookie;

  const user = await getUser();
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("default_workspace_id")
    .eq("id", user!.id)
    .maybeSingle();
  return workspaces.find((w) => w.id === profile?.default_workspace_id) ?? workspaces[0] ?? null;
});

/** For pages inside the app shell: user + workspace, or redirect to onboarding. */
export async function requireWorkspace() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace();
  if (!workspace) redirect("/onboarding");
  return { user, workspace };
}

export class AuthorizationError extends Error {}

/**
 * For server actions. Verifies the user belongs to `workspaceId` with at least
 * `minRole`. Never trusts a workspace id from the client without this check.
 */
export async function requireWorkspaceRole(workspaceId: string, minRole: WorkspaceRole) {
  const user = await getUser();
  if (!user) throw new AuthorizationError("Your session has expired. Sign in again.");
  const workspaces = await getWorkspaces();
  const ws = workspaces.find((w) => w.id === workspaceId);
  if (!ws || RANK[ws.role] < RANK[minRole]) {
    throw new AuthorizationError("You don't have permission to do that in this workspace.");
  }
  return { user, workspace: ws };
}

export function hasRole(role: WorkspaceRole, minRole: WorkspaceRole) {
  return RANK[role] >= RANK[minRole];
}

export const getProducts = cache(async (workspaceId: string): Promise<ProductSummary[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, name, website_url, onboarding_step")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("competitor_of", null) // competitors' tracking products aren't the workspace's products
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load products: ${error.message}`);
  return (data ?? []).map((p) => ({
    id: p.id as string,
    name: p.name as string,
    websiteUrl: p.website_url as string | null,
    onboardingStep: p.onboarding_step as number,
  }));
});

export const getActiveProduct = cache(async (workspaceId: string): Promise<ProductSummary | null> => {
  const products = await getProducts(workspaceId);
  const cookieStore = await cookies();
  const wanted = cookieStore.get(PRODUCT_COOKIE)?.value;
  return products.find((p) => p.id === wanted) ?? products[0] ?? null;
});

export interface AccountPlan {
  plan: Plan;
  status: SubscriptionStatus | null;
  internalGrant: InternalGrant | null;
  /** The workspace whose subscription (or grant) sets the plan for all the owner's workspaces. */
  billingWorkspaceId: string;
  billingWorkspaceName: string | null;
  /** Products and keywords in use across all the owner's workspaces (null: unknown). */
  activeProducts: number | null;
  activeKeywords: number | null;
}

/**
 * The plan a workspace runs on. One plan per account: every workspace a person
 * owns shares the plan held by the best of them (see migration
 * 20261129000001_account_shared_plan.sql), and invited members use the owner's.
 */
export const getWorkspacePlan = cache(async (workspaceId: string): Promise<AccountPlan> => {
  const supabase = await createClient();
  const [{ data: shared, error: sharedError }, { data: plans, error }] = await Promise.all([
    supabase.rpc("workspace_plan", { p_workspace_id: workspaceId }),
    supabase.from("plans").select("*"),
  ]);
  if (error) throw new Error(`Failed to load plans: ${error.message}`);
  const pick = (id: string) => (plans ?? []).find((p) => p.id === id) ?? (plans ?? []).find((p) => p.id === "free");

  if (!sharedError && shared) {
    const r = shared as { plan_id: string; billing_workspace_id: string; billing_workspace_name: string | null; subscription_status: SubscriptionStatus | null;
      grant: InternalGrant | null; active_products: number; active_keywords: number };
    const row = pick(r.plan_id);
    if (!row) throw new Error("Plan configuration missing (no 'free' plan row).");
    return {
      plan: planFromRow(row as PlanRow), status: r.subscription_status ?? null,
      internalGrant: grantIsActive(r.grant) ? r.grant : null,
      billingWorkspaceId: r.billing_workspace_id, billingWorkspaceName: r.billing_workspace_name,
      activeProducts: Number(r.active_products), activeKeywords: Number(r.active_keywords),
    };
  }

  // Before the shared-plan migration is applied: this workspace's own plan.
  const [{ data: sub }, { data: grant }] = await Promise.all([
    supabase.from("subscriptions").select("plan_id, status").eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("internal_plan_grants").select("plan_id, reason, expires_at, revoked_at").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  const g = grantIsActive(grant as InternalGrant | null) ? (grant as InternalGrant) : null;
  const row = pick(effectivePlanId(sub as { plan_id: string; status: SubscriptionStatus } | null, g));
  if (!row) throw new Error("Plan configuration missing (no 'free' plan row).");
  return {
    plan: planFromRow(row as PlanRow), status: (sub?.status as SubscriptionStatus | undefined) ?? null, internalGrant: g,
    billingWorkspaceId: workspaceId, billingWorkspaceName: null, activeProducts: null, activeKeywords: null,
  };
});

/** Current billing period usage (mention allowance, keywords). Null if it can't be read. */
export const getWorkspaceUsage = cache(async (workspaceId: string): Promise<WorkspaceUsage | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_usage", { p_workspace_id: workspaceId });
  if (error || !data) return null;
  return usageFromRpc(data as Record<string, unknown>);
});

/** Keyword allowance for editing one product: the plan's account-wide allowance minus every other active keyword. */
export async function getKeywordSlots(workspaceId: string, productId: string): Promise<{ planName: string; max: number; available: number }> {
  const supabase = await createClient();
  const [account, { data: others }, { data: here }] = await Promise.all([
    getWorkspacePlan(workspaceId),
    supabase.from("product_aliases").select("product_id, products!inner(archived_at)")
      .eq("workspace_id", workspaceId).eq("enabled", true).neq("product_id", productId).is("products.archived_at", null).limit(10_000),
    supabase.from("product_aliases").select("id").eq("product_id", productId).eq("enabled", true).limit(10_000),
  ]);
  const { plan, activeKeywords } = account;
  // Account-wide count when known (other workspaces' keywords count too); this workspace's otherwise.
  const usedElsewhere = activeKeywords !== null ? Math.max(0, activeKeywords - (here ?? []).length) : (others ?? []).length;
  return { planName: plan.name, max: plan.maxKeywords, available: Math.max(0, plan.maxKeywords - usedElsewhere) };
}
