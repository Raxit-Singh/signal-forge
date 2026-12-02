-- Changing plan starts a new billing period at the payment provider. The mention and AI allowances were counted per
-- period, so every plan change started the month's usage again from zero. Usage from a period that the plan change
-- cut short (it started less than 28 days before the new one) now carries into the new period. A normal renewal
-- starts a full month (28 days or more) after the previous period, so nothing carries then.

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
  carried integer;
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

  if not exists (select 1 from public.mention_usage_periods where workspace_id = ws and period_start = per.period_start) then
    -- A period cut short by a plan change: its usage counts in the new one.
    select coalesce(m.mentions_consumed, 0) into carried
      from public.mention_usage_periods m
     where m.workspace_id = ws and m.period_start < per.period_start and m.period_start > per.period_start - interval '28 days'
     order by m.period_start desc limit 1;
    insert into public.mention_usage_periods (workspace_id, period_start, period_end, plan_id, mention_allowance, mentions_consumed, exhausted_at)
    values (ws, per.period_start, per.period_end, pl.id, allowance, coalesce(carried, 0),
            case when coalesce(carried, 0) >= allowance then now() end)
    on conflict (workspace_id, period_start) do nothing;
  end if;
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

create or replace function private.ai_tokens_used(ws uuid, per timestamptz, p_billed_to text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(case when status = 'reserved' then reserved_tokens else input_tokens + output_tokens end), 0)::bigint
    from public.ai_usage_records
   where workspace_id in (select private.account_workspaces(ws))
     and period_start <= per and period_start > per - interval '28 days'
     and billed_to = p_billed_to and status <> 'released';
$$;

-- AI tokens used this billing period and the plan's allowance, for the billing page (any member of the workspace).
create or replace function public.workspace_ai_usage(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  per record;
begin
  if not private.has_workspace_role(p_workspace_id, 'viewer') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into per from private.billing_period(p_workspace_id, now());
  return jsonb_build_object(
    'used', private.ai_tokens_used(p_workspace_id, per.period_start, 'signalforge'),
    'allowance', (select coalesce(monthly_ai_token_budget, 0) from public.plans where id = private.effective_plan_id(p_workspace_id)));
end;
$$;
revoke all on function public.workspace_ai_usage(uuid) from public, anon;
grant execute on function public.workspace_ai_usage(uuid) to authenticated;
