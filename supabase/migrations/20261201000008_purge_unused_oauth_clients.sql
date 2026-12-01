-- Anyone can register an OAuth client (RFC 7591, needed by Claude and other MCP apps). Registration is rate
-- limited in the app; clients that never got a grant are removed after a day so the table can't grow forever, and so are
-- idle per-caller rate-limit rows.
create or replace function public.svc_purge_unused_oauth_clients()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.oauth_clients c
     where c.created_at < now() - interval '1 day'
       and not exists (select 1 from public.oauth_grants g where g.client_id = c.client_id)
    returning 1),
  -- Per-caller and per-workspace rate-limit rows (OAuth registration, GitHub checks) that have been idle a day.
  idle as (
    delete from public.rate_limit_buckets b
     where (b.key like 'oauth-register:ip:%' or b.key like 'github-dup:ws:%') and b.updated_at < now() - interval '1 day'
    returning 1)
  select (select count(*)::int from gone) + (select count(*)::int from idle);
$$;
revoke all on function public.svc_purge_unused_oauth_clients() from public, anon, authenticated;
grant execute on function public.svc_purge_unused_oauth_clients() to service_role;
