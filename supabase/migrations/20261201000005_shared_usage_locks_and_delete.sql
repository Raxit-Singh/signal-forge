-- 1. The AI token check takes its lock per billing account, not per workspace: the plan's tokens are shared by
--    all of an owner's workspaces, so two workspaces reserving at once could both pass the check.
create or replace function public.svc_ai_reserve(p_workspace_id uuid, p_product_id uuid, p_provider ai_provider, p_model text, p_purpose text, p_billed_to text, p_tokens bigint, p_microusd bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  per record;
  budget bigint;
  cap bigint;
  used bigint;
  g numeric;
  month_spent bigint;
  new_id bigint;
begin
  if p_billed_to not in ('signalforge', 'byok', 'test') or p_tokens < 0 then
    raise exception 'invalid reservation';
  end if;
  perform private.ai_release_stale();
  -- The plan's AI tokens are shared by every workspace of the billing account, so the check is serialised per account.
  perform pg_advisory_xact_lock(hashtext('ai:' || coalesce(private.billing_owner(p_workspace_id), p_workspace_id)::text));
  select * into per from private.billing_period(p_workspace_id, now());
  used := private.ai_tokens_used(p_workspace_id, per.period_start, p_billed_to);

  if p_billed_to = 'signalforge' then
    select monthly_ai_token_budget into budget from public.plans where id = private.effective_plan_id(p_workspace_id);
    if used + p_tokens > coalesce(budget, 0) then
      return jsonb_build_object('ok', false, 'reason', 'plan_budget', 'used', used, 'limit', coalesce(budget, 0));
    end if;
    if p_microusd is null then
      return jsonb_build_object('ok', false, 'reason', 'unknown_price');
    end if;
    perform pg_advisory_xact_lock(hashtext('ai:global'));
    select monthly_limit_usd into g from public.ai_global_budget where id;
    if g is null then
      return jsonb_build_object('ok', false, 'reason', 'global_budget_missing');
    end if;
    select coalesce(sum(case when status = 'reserved' then coalesce(reserved_microusd, 0) else cost_microusd end), 0)::bigint
      into month_spent
      from public.ai_usage_records
     where billed_to = 'signalforge' and status <> 'released'
       and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
    if month_spent + p_microusd > g * 1000000 then
      return jsonb_build_object('ok', false, 'reason', 'global_budget');
    end if;
  elsif p_billed_to = 'byok' then
    select byok_monthly_token_cap into cap from public.ai_settings where workspace_id = p_workspace_id;
    if cap is not null and used + p_tokens > cap then
      return jsonb_build_object('ok', false, 'reason', 'byok_cap', 'used', used, 'limit', cap);
    end if;
  end if;

  insert into public.ai_usage_records (workspace_id, product_id, provider, model, purpose, billed_to, success, status,
                                       period_start, reserved_tokens, reserved_microusd, cost_known)
  values (p_workspace_id, p_product_id, p_provider, p_model, p_purpose, p_billed_to, false, 'reserved',
          per.period_start, p_tokens, p_microusd, p_microusd is not null)
  returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id);
end;
$function$;

-- 2. Deleting a workspace must not hand back the month's shared allowance. Its current-period usage (mentions,
--    AI tokens, paid-source spend) moves to another workspace of the same account. When a user deletes the
--    account's last workspace while it has usage this period, the delete is refused: they can create the new
--    workspace first. Service-role deletes (account deletion) are never blocked.
create or replace function private.keep_period_usage_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  per record;
  survivor uuid;
  survivor_product uuid;
  month date := date_trunc('month', now())::date;
  has_usage boolean;
begin
  select * into per from private.billing_period(old.id, now());
  has_usage := exists (select 1 from public.mention_usage_periods u
                        where u.workspace_id = old.id and u.period_start = per.period_start and u.mentions_consumed > 0)
            or exists (select 1 from public.ai_usage_records r
                        where r.workspace_id = old.id and r.period_start = per.period_start and r.status <> 'released' and r.billed_to = 'signalforge')
            or exists (select 1 from public.api_cost_allocations al join public.api_cost_ledger l on l.id = al.ledger_id
                        where al.workspace_id = old.id and l.period_start = month and l.status <> 'released');
  if not has_usage then
    return old;
  end if;

  -- Prefer the account's billing workspace, else its oldest other workspace.
  select w.id into survivor
    from private.account_workspaces(old.id) a(id)
    join public.workspaces w on w.id = a.id
   where w.id <> old.id
   order by (w.id = private.billing_workspace(old.id)) desc, w.created_at
   limit 1;
  if survivor is not null then
    select p.id into survivor_product from public.products p where p.workspace_id = survivor order by p.created_at limit 1;
  end if;

  if survivor is null or (survivor_product is null and exists (
       select 1 from public.api_cost_allocations al join public.api_cost_ledger l on l.id = al.ledger_id
        where al.workspace_id = old.id and l.period_start = month)) then
    if auth.uid() is null then
      return old; -- account deletion or an operator: nothing left to keep the usage on
    end if;
    raise exception 'This workspace has used part of this month''s allowance. Create your other workspace first (with a product), then delete this one.'
      using errcode = 'P0001', hint = 'usage_this_period';
  end if;

  insert into public.mention_usage_periods as u
    (workspace_id, period_start, period_end, plan_id, mention_allowance, mentions_consumed, mentions_held,
     mentions_not_held, mentions_released, metering_started_at, exhausted_at)
  select survivor, d.period_start, d.period_end, d.plan_id, d.mention_allowance, d.mentions_consumed, 0, 0, 0,
         d.metering_started_at, d.exhausted_at
    from public.mention_usage_periods d
   where d.workspace_id = old.id and d.period_start = per.period_start and d.mentions_consumed > 0
  on conflict (workspace_id, period_start) do update
    set mentions_consumed = u.mentions_consumed + excluded.mentions_consumed, updated_at = now();

  update public.ai_usage_records set workspace_id = survivor, product_id = null
   where workspace_id = old.id and period_start = per.period_start;

  if survivor_product is not null then
    insert into public.api_cost_allocations as a (ledger_id, workspace_id, product_id, boost_id, share)
    select al.ledger_id, survivor, survivor_product, null, sum(al.share)
      from public.api_cost_allocations al join public.api_cost_ledger l on l.id = al.ledger_id
     where al.workspace_id = old.id and l.period_start = month
     group by al.ledger_id
    on conflict (ledger_id, product_id) do update set share = a.share + excluded.share;
  end if;
  return old;
end;
$$;
revoke all on function private.keep_period_usage_on_delete() from public, anon, authenticated;

drop trigger if exists workspaces_keep_period_usage on public.workspaces;
create trigger workspaces_keep_period_usage
  before delete on public.workspaces
  for each row execute function private.keep_period_usage_on_delete();
