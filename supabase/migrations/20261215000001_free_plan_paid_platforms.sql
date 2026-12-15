-- Paid platforms on the Free plan, with a tight cost cap (owner's decision, 2026-12-15). Additive.
--
--   * Free: every platform, up to $1 of paid searches per account a month.
--   * All Free accounts together: at most $20 a month (pool_usd), so free sign-ups can never
--     use up the budget paying customers need. Paid plans have no pool (null).
--   * The operator's global and API Direct limits go from $50 to $150 a month, so one Scale
--     customer can use the $150 their plan allows. These are ceilings, not planned spend.

alter table public.plan_paid_allowances
  add column if not exists pool_usd numeric(10, 4) check (pool_usd is null or pool_usd >= 0);
comment on column public.plan_paid_allowances.pool_usd is
  'Most that all accounts on this plan may spend together on paid sources in a month; null = no shared limit';

update public.plan_paid_allowances set monthly_usd = 1, pool_usd = 20 where plan_id = 'free';

update public.api_budgets set monthly_limit_usd = 150
 where (scope = 'global' or (scope = 'provider' and provider = 'apidirect')) and monthly_limit_usd < 150;

-- What is left this month of the pool of a workspace's plan ('Infinity' when the plan has none).
create or replace function private.plan_pool_left(ws uuid, p_period date)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  plan text := private.effective_plan_id(ws);
  pool numeric;
  spent numeric;
begin
  select a.pool_usd into pool from public.plan_paid_allowances a where a.plan_id = plan;
  if pool is null then return 'Infinity'::numeric; end if;
  select coalesce(sum(x.usd), 0) into spent from (
    select al.workspace_id, sum(private.ledger_amount(l) * al.share) as usd
      from public.api_cost_allocations al join public.api_cost_ledger l on l.id = al.ledger_id
     where l.period_start = p_period
     group by al.workspace_id
  ) x where private.effective_plan_id(x.workspace_id) = plan;
  return pool - spent;
end;
$$;
revoke all on function private.plan_pool_left(uuid, date) from public, anon, authenticated;

-- As in 20261129000002, plus the pool check.
create or replace function private.reserve_api_spend(
  p_platform text, p_pricing_key text, p_units integer, p_purpose text,
  p_members jsonb, p_job_id uuid default null, p_fingerprint text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  price public.provider_pricing;
  est numeric;
  period date := date_trunc('month', now())::date;
  lim numeric;
  spent numeric;
  accepted jsonb := '[]'::jsonb;
  candidates jsonb;
  m jsonb;
  share numeric;
  changed boolean;
  ws_limit numeric;
  boost public.launch_boosts;
  boost_used integer;
  lid uuid;
begin
  if p_units is null or p_units < 1 or p_units > 1000 then
    raise exception 'invalid units' using errcode = '22023';
  end if;
  if jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) = 0 or jsonb_array_length(p_members) > 500 then
    raise exception 'members must be a non-empty array' using errcode = '22023';
  end if;

  select * into price from private.current_price(p_pricing_key);
  if price.pricing_key is null or price.platform::text <> p_platform then
    return jsonb_build_object('ok', false, 'reason', 'unpriced');
  end if;
  est := price.price_usd * p_units;

  perform pg_advisory_xact_lock(hashtext('signalforge:api_spend'));

  -- Reservations older than 15 minutes belong to crashed workers: keep counting them.
  update public.api_cost_ledger set status = 'unknown'
   where status = 'reserved' and reserved_at < now() - interval '15 minutes';

  select monthly_limit_usd into lim from public.api_budgets where scope = 'global';
  if lim is null or lim <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_global_budget');
  end if;
  select coalesce(sum(private.ledger_amount(l)), 0) into spent from public.api_cost_ledger l where l.period_start = period;
  if spent + est > lim then
    return jsonb_build_object('ok', false, 'reason', 'global_budget_exhausted');
  end if;

  select monthly_limit_usd into lim from public.api_budgets where scope = 'provider' and provider = price.provider;
  if lim is not null then
    select coalesce(sum(private.ledger_amount(l)), 0) into spent
      from public.api_cost_ledger l where l.period_start = period and l.provider = price.provider;
    if spent + est > lim then
      return jsonb_build_object('ok', false, 'reason', 'provider_budget_exhausted');
    end if;
  end if;

  select monthly_limit_usd into lim from public.api_budgets where scope = 'platform' and platform::text = p_platform;
  if lim is not null then
    select coalesce(sum(private.ledger_amount(l)), 0) into spent
      from public.api_cost_ledger l where l.period_start = period and l.platform::text = p_platform;
    if spent + est > lim then
      return jsonb_build_object('ok', false, 'reason', 'platform_budget_exhausted');
    end if;
  end if;

  -- Per-member checks; drop members that can't afford their share until stable.
  candidates := p_members;
  loop
    accepted := '[]'::jsonb;
    changed := false;
    share := est / jsonb_array_length(candidates);
    for m in select * from jsonb_array_elements(candidates) loop
      -- Account allowance: the plan's paid budget, shared by the owner's workspaces, optionally lowered by a workspace budget row.
      select least(coalesce(a.monthly_usd, 0), coalesce(b.monthly_limit_usd, 'Infinity'::numeric)) into ws_limit
        from (select 1) one
        left join public.plan_paid_allowances a on a.plan_id = private.effective_plan_id((m ->> 'workspace_id')::uuid)
        left join public.api_budgets b on b.scope = 'workspace' and b.workspace_id = (m ->> 'workspace_id')::uuid;
      select coalesce(sum(private.ledger_amount(l) * al.share), 0) into spent
        from public.api_cost_allocations al join public.api_cost_ledger l on l.id = al.ledger_id
       where al.workspace_id in (select private.account_workspaces((m ->> 'workspace_id')::uuid)) and l.period_start = period;
      if spent + share > ws_limit then changed := true; continue; end if;

      -- Plans with a pool (Free): all their accounts together stay inside it, so they can't use up what paying accounts need.
      if private.plan_pool_left((m ->> 'workspace_id')::uuid, period) < est then changed := true; continue; end if;

      select monthly_limit_usd into lim from public.api_budgets where scope = 'product' and product_id = (m ->> 'product_id')::uuid;
      if lim is not null then
        select coalesce(sum(private.ledger_amount(l) * al.share), 0) into spent
          from public.api_cost_allocations al join public.api_cost_ledger l on l.id = al.ledger_id
         where al.product_id = (m ->> 'product_id')::uuid and l.period_start = period;
        if spent + share > lim then changed := true; continue; end if;
      end if;

      if m ->> 'boost_id' is not null then
        select * into boost from public.launch_boosts where id = (m ->> 'boost_id')::uuid;
        select count(*) into boost_used from public.api_cost_allocations al
          join public.api_cost_ledger l on l.id = al.ledger_id
         where al.boost_id = boost.id and l.status <> 'released';
        if boost.id is null or boost.canceled_at is not null or now() not between boost.starts_at and boost.ends_at
           or boost_used + 1 > boost.max_paid_checks then
          changed := true; continue;
        end if;
      end if;

      accepted := accepted || jsonb_build_array(m);
    end loop;
    exit when not changed or jsonb_array_length(accepted) = 0;
    candidates := accepted;
  end loop;

  if jsonb_array_length(accepted) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'workspace_budget_exhausted');
  end if;

  insert into public.api_cost_ledger
    (provider, platform, endpoint, pricing_key, purpose, units_requested, unit_price_usd, estimated_usd, job_id, query_fingerprint)
  values (price.provider, price.platform, price.endpoint, price.pricing_key, p_purpose, p_units, price.price_usd, est, p_job_id, p_fingerprint)
  returning id into lid;

  insert into public.api_cost_allocations (ledger_id, workspace_id, product_id, boost_id, share)
  select lid, (a ->> 'workspace_id')::uuid, (a ->> 'product_id')::uuid, (a ->> 'boost_id')::uuid,
         round(1.0 / jsonb_array_length(accepted), 6)
    from jsonb_array_elements(accepted) a;

  return jsonb_build_object('ok', true, 'ledger_id', lid, 'estimated_usd', est, 'members', accepted);
end;
$$;

create or replace function public.svc_paid_budget_context(p_product_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    -- 0 while the plan's pool is used up, so paid searches wait instead of being tried and refused.
    'allowance_usd', case when private.plan_pool_left(p.workspace_id, date_trunc('month', now())::date) <= 0 then 0
                          else least(coalesce(a.monthly_usd, 0), coalesce(b.monthly_limit_usd, coalesce(a.monthly_usd, 0))) end,
    'spent_usd', (select coalesce(sum(private.ledger_amount(l) * al.share), 0)
                    from public.api_cost_allocations al join public.api_cost_ledger l on l.id = al.ledger_id
                   where al.workspace_id in (select private.account_workspaces(p.workspace_id)) and l.period_start = date_trunc('month', now())::date),
    'paid_products', (select count(distinct mq.product_id) from public.monitoring_queries mq
                        join public.products pp on pp.id = mq.product_id and pp.archived_at is null
                       where mq.workspace_id in (select private.account_workspaces(p.workspace_id)) and mq.enabled and mq.competitor_id is null
                         and private.is_paid_provider(mq.provider::text)),
    'month_end', date_trunc('month', now()) + interval '1 month',
    'prices', (select coalesce(jsonb_object_agg(x.pricing_key, x.price_usd), '{}'::jsonb) from (
                 select distinct on (pricing_key) pricing_key, price_usd from public.provider_pricing
                  where effective_from <= now() order by pricing_key, effective_from desc) x)
  )
  from public.products p
  left join public.plan_paid_allowances a on a.plan_id = private.effective_plan_id(p.workspace_id)
  left join public.api_budgets b on b.scope = 'workspace' and b.workspace_id = p.workspace_id
  where p.id = p_product_id;
$$;
