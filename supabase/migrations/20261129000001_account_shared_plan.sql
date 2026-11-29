-- One plan per account (owner's decision, 2026-11-29). Additive: functions are
-- replaced, no table or data is changed.
--
-- A person may own up to 5 workspaces (unchanged). Everything a plan allows is
-- now shared by all the workspaces that person owns: products, keywords
-- (including competitors') and the monthly mention allowance. The owner decides
-- how to spread them. People invited into a workspace use its owner's plan.
--
--   * The "billing owner" of a workspace is its earliest owner.
--   * The owner's plan is the best plan held by any workspace they own (a
--     subscription or an internal grant); otherwise Free. Its period is that
--     workspace's period, and every workspace of the owner uses it.
--   * Mentions: each workspace keeps its own usage row (so nothing else changes),
--     but its allowance is set to what the plan allows minus what the owner's
--     other workspaces have already used this period. Usage rows of one owner are
--     updated under one lock.

-- ---------------------------------------------------------------------------
-- Who pays for a workspace, and which workspaces share one plan
-- ---------------------------------------------------------------------------
create or replace function private.billing_owner(ws uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.workspace_members m
   where m.workspace_id = ws and m.role = 'owner'
   order by m.created_at, m.user_id
   limit 1;
$$;

revoke all on function private.billing_owner(uuid) from public, anon, authenticated;

-- Workspaces whose billing owner is this user (a co-owner of someone else's
-- workspace does not take it into their own allowance).
create or replace function private.owned_workspaces(uid uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.workspace_id from public.workspace_members m
   where m.user_id = uid and m.role = 'owner'
     and private.billing_owner(m.workspace_id) = uid;
$$;

revoke all on function private.owned_workspaces(uuid) from public, anon, authenticated;

-- All workspaces sharing ws's plan (ws itself when it has no owner).
create or replace function private.account_workspaces(ws uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select w from private.owned_workspaces(private.billing_owner(ws)) w
  union
  select ws;
$$;

revoke all on function private.account_workspaces(uuid) from public, anon, authenticated;

-- The plan a workspace holds by itself (the previous effective_plan_id).
create or replace function private.own_plan_id(ws uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.active_internal_grant(ws),
    (select s.plan_id
       from public.subscriptions s
      where s.workspace_id = ws
        and s.status in ('active', 'trialing', 'past_due')),
    'free'
  );
$$;

revoke all on function private.own_plan_id(uuid) from public, anon, authenticated;

-- The workspace whose plan and billing period the whole account uses: the one
-- holding the best plan, else the oldest.
create or replace function private.billing_workspace(ws uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select a.w
      from private.account_workspaces(ws) a(w)
      join public.workspaces wk on wk.id = a.w
      join public.plans pl on pl.id = private.own_plan_id(a.w)
     order by pl.sort_order desc, wk.created_at, wk.id
     limit 1
  ), ws);
$$;

revoke all on function private.billing_workspace(uuid) from public, anon, authenticated;

create or replace function private.effective_plan_id(ws uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.own_plan_id(private.billing_workspace(ws));
$$;

-- ---------------------------------------------------------------------------
-- Billing period: every workspace of an account uses the paying workspace's.
-- ---------------------------------------------------------------------------
create or replace function private.own_billing_period(ws uuid, at timestamptz default now())
returns table (period_start timestamptz, period_end timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s timestamptz;
  e timestamptz;
  anchor timestamptz;
  k integer;
begin
  select sub.current_period_start, sub.current_period_end into s, e from public.subscriptions sub where sub.workspace_id = ws;
  if s is null or e is null or e <= s then
    s := date_trunc('month', at);
    e := s + interval '1 month';
  end if;
  anchor := s;
  if at >= s and at < e then
    if e <= s + interval '45 days' then
      return query select s, e;
      return;
    end if;
    k := (extract(year from age(at, anchor)) * 12 + extract(month from age(at, anchor)))::integer;
    while anchor + make_interval(months => k) > at loop k := k - 1; end loop;
    while anchor + make_interval(months => k + 1) <= at loop k := k + 1; end loop;
    return query select anchor + make_interval(months => k), least(anchor + make_interval(months => k + 1), e);
    return;
  end if;
  k := (extract(year from age(at, anchor)) * 12 + extract(month from age(at, anchor)))::integer;
  while anchor + make_interval(months => k) > at loop k := k - 1; end loop;
  while anchor + make_interval(months => k + 1) <= at loop k := k + 1; end loop;
  return query select case when at >= e then greatest(anchor + make_interval(months => k), e) else anchor + make_interval(months => k) end,
                      anchor + make_interval(months => k + 1);
end;
$$;

revoke all on function private.own_billing_period(uuid, timestamptz) from public, anon, authenticated;

create or replace function private.billing_period(ws uuid, at timestamptz default now())
returns table (period_start timestamptz, period_end timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.own_billing_period(private.billing_workspace(ws), at);
$$;

-- ---------------------------------------------------------------------------
-- Mentions: one allowance per account
-- ---------------------------------------------------------------------------
create or replace function private.lock_usage_period(ws uuid)
returns public.mention_usage_periods
language plpgsql
security definer
set search_path = ''
as $$
declare
  per record;
  pl public.plans;
  u public.mention_usage_periods;
  owner_id uuid := private.billing_owner(ws);
  others integer;
  allowance integer;
begin
  -- One lock per account, so two workspaces can't both spend the last mentions.
  perform pg_advisory_xact_lock(hashtextextended('usage:' || coalesce(owner_id::text, ws::text), 0));
  select * into per from private.billing_period(ws, now());
  select * into pl from public.plans where id = private.effective_plan_id(ws);
  select coalesce(sum(m.mentions_consumed), 0) into others
    from public.mention_usage_periods m
   where m.period_start = per.period_start
     and m.workspace_id <> ws
     and m.workspace_id in (select private.account_workspaces(ws));
  allowance := greatest(0, pl.monthly_mention_limit - others);

  insert into public.mention_usage_periods (workspace_id, period_start, period_end, plan_id, mention_allowance)
  values (ws, per.period_start, per.period_end, pl.id, allowance)
  on conflict (workspace_id, period_start) do nothing;
  select * into u from public.mention_usage_periods
   where workspace_id = ws and period_start = per.period_start for update;
  -- Upgrades raise the allowance at once; downgrades and other workspaces' use lower it.
  if u.plan_id <> pl.id or u.mention_allowance <> allowance then
    update public.mention_usage_periods
       set plan_id = pl.id, mention_allowance = allowance,
           exhausted_at = case when mentions_consumed >= allowance then coalesce(exhausted_at, now()) end
     where workspace_id = ws and period_start = per.period_start
     returning * into u;
  end if;
  return u;
end;
$$;

create or replace function private.allowance_exhausted_until(ws uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select per.period_end
    from private.billing_period(ws, now()) per,
         public.plans pl
   where pl.id = private.effective_plan_id(ws)
     and (select coalesce(sum(m.mentions_consumed), 0)
            from public.mention_usage_periods m
           where m.period_start = per.period_start
             and m.workspace_id in (select private.account_workspaces(ws))) >= pl.monthly_mention_limit;
$$;

-- Usage as the account sees it: one allowance, one keyword and product count.
create or replace function private.workspace_usage(ws uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  per record;
  pl public.plans;
  g public.internal_plan_grants;
  bw uuid := private.billing_workspace(ws);
  allowance integer;
  consumed integer;
  held integer;
  not_held integer;
  exhausted timestamptz;
  metering timestamptz;
begin
  select * into per from private.billing_period(ws, now());
  select * into pl from public.plans where id = private.effective_plan_id(ws);
  select * into g from public.internal_plan_grants
   where workspace_id = bw and revoked_at is null and (expires_at is null or expires_at > now());
  select coalesce(sum(m.mentions_consumed), 0), coalesce(sum(m.mentions_held), 0), coalesce(sum(m.mentions_not_held), 0),
         max(m.exhausted_at), min(m.metering_started_at)
    into consumed, held, not_held, exhausted, metering
    from public.mention_usage_periods m
   where m.period_start = per.period_start
     and m.workspace_id in (select private.account_workspaces(ws));
  allowance := pl.monthly_mention_limit;
  return jsonb_build_object(
    'plan_id', pl.id, 'plan_name', pl.name, 'price_cents_monthly', pl.price_cents_monthly,
    'entitlement', case when g.workspace_id is not null then g.reason else 'subscription' end,
    'entitlement_expires_at', g.expires_at,
    'billing_workspace_id', bw,
    'billing_workspace_name', (select w.name from public.workspaces w where w.id = bw),
    'shared_workspaces', (select count(*) from private.account_workspaces(ws)),
    'period_start', per.period_start, 'period_end', per.period_end,
    'mention_allowance', allowance, 'mentions_consumed', consumed,
    'mentions_remaining', greatest(0, allowance - consumed),
    'mentions_held', held, 'mentions_not_held', not_held,
    'exhausted_at', case when consumed >= allowance then coalesce(exhausted, now()) end,
    'metering_started_at', metering,
    'max_keywords', pl.max_keywords,
    'active_keywords', (select count(*) from public.product_aliases a join public.products p on p.id = a.product_id
                         where a.workspace_id in (select private.account_workspaces(ws)) and a.enabled and p.archived_at is null),
    'max_products', pl.max_products,
    'active_products', (select count(*) from public.products p
                         where p.workspace_id in (select private.account_workspaces(ws))
                           and p.archived_at is null and p.competitor_of is null),
    'keyword_refresh_target_minutes', pl.keyword_refresh_target_minutes,
    'monitoring_interval_minutes', pl.monitoring_interval_minutes
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Products and keywords: counted across the account
-- ---------------------------------------------------------------------------
create or replace function private.enforce_product_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_allowed integer;
  current_count integer;
begin
  if new.competitor_of is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null) then
    return new;  -- only inserts and un-archiving consume a slot
  end if;
  if new.archived_at is not null then
    return new;
  end if;
  -- Unauthorised writers are rejected by RLS; do not leak plan details to them.
  if (select auth.uid()) is not null and not private.has_workspace_role(new.workspace_id, 'admin') then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('products:' || coalesce(private.billing_owner(new.workspace_id)::text, new.workspace_id::text), 0));

  select p.max_products into max_allowed
    from public.plans p
   where p.id = private.effective_plan_id(new.workspace_id);

  select count(*) into current_count
    from public.products pr
   where pr.workspace_id in (select private.account_workspaces(new.workspace_id))
     and pr.archived_at is null
     and pr.competitor_of is null
     and pr.id <> new.id;

  if current_count >= coalesce(max_allowed, 0) then
    raise exception 'Your plan includes % product% in total across all your workspaces. Archive a product or change plan to add another.', coalesce(max_allowed, 0), case when coalesce(max_allowed, 0) = 1 then '' else 's' end
      using errcode = 'P0001', hint = 'plan_limit:max_products';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_keyword_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim integer;
  plan_name text;
  n integer;
  is_competitor boolean;
begin
  select p.competitor_of is not null into is_competitor from public.products p where p.id = new.product_id;
  if not new.enabled or exists (select 1 from public.products p where p.id = new.product_id and p.archived_at is not null) then
    return null;
  end if;
  if is_competitor then
    select count(*) into n from public.product_aliases a where a.product_id = new.product_id and a.enabled;
    if n > private.competitor_max_keywords() then
      raise exception 'A competitor can have at most % keywords.', private.competitor_max_keywords()
        using errcode = 'P0001', hint = 'plan_limit:competitor_keywords';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('keywords:' || coalesce(private.billing_owner(new.workspace_id)::text, new.workspace_id::text), 0));
  select p.max_keywords, p.name into lim, plan_name from public.plans p where p.id = private.effective_plan_id(new.workspace_id);
  select count(*) into n from public.product_aliases a join public.products p on p.id = a.product_id
   where a.workspace_id in (select private.account_workspaces(new.workspace_id)) and a.enabled and p.archived_at is null;
  if n > coalesce(lim, 0) then
    raise exception 'Your % plan includes % keyword% in total, across all your workspaces, for your products and competitors. Turn some off or change plan.',
      plan_name, coalesce(lim, 0), case when coalesce(lim, 0) = 1 then '' else 's' end
      using errcode = 'P0001', hint = 'plan_limit:max_keywords';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- For the app: the plan a workspace runs on and where it comes from.
-- ---------------------------------------------------------------------------
create or replace function public.workspace_plan(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bw uuid;
begin
  if not private.has_workspace_role(p_workspace_id, 'viewer') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  bw := private.billing_workspace(p_workspace_id);
  return jsonb_build_object(
    'plan_id', private.effective_plan_id(p_workspace_id),
    'billing_workspace_id', bw,
    'billing_workspace_name', (select w.name from public.workspaces w where w.id = bw),
    'subscription_status', (select s.status from public.subscriptions s where s.workspace_id = bw),
    'grant', (select jsonb_build_object('plan_id', g.plan_id, 'reason', g.reason, 'expires_at', g.expires_at, 'revoked_at', g.revoked_at)
                from public.internal_plan_grants g where g.workspace_id = bw),
    'active_products', (select count(*) from public.products p
                         where p.workspace_id in (select private.account_workspaces(p_workspace_id))
                           and p.archived_at is null and p.competitor_of is null),
    'active_keywords', (select count(*) from public.product_aliases a join public.products p on p.id = a.product_id
                         where a.workspace_id in (select private.account_workspaces(p_workspace_id)) and a.enabled and p.archived_at is null)
  );
end;
$$;

revoke all on function public.workspace_plan(uuid) from public, anon;
grant execute on function public.workspace_plan(uuid) to authenticated;

-- Keywords enabled in the account's other workspaces (for spreading the keyword
-- allowance over one workspace's products).
create or replace function public.svc_account_keywords_elsewhere(p_workspace_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.product_aliases a join public.products p on p.id = a.product_id
   where a.workspace_id in (select private.account_workspaces(p_workspace_id))
     and a.workspace_id <> p_workspace_id
     and a.enabled and p.archived_at is null;
$$;

revoke all on function public.svc_account_keywords_elsewhere(uuid) from public, anon, authenticated;
grant execute on function public.svc_account_keywords_elsewhere(uuid) to service_role;
