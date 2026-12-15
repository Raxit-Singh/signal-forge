-- Anonymous visit counts for the public site (additive): which channels bring visits and sign-ups.
-- Only daily totals are kept: no cookies, addresses, browsers or visitor ids. Written by the
-- server (src/app/api/hit), read by the staff page /admin/traffic.

create table public.site_traffic_daily (
  day date not null default (now() at time zone 'utc')::date,
  event text not null check (event in ('visit', 'view', 'signup')),
  path text not null check (length(path) between 1 and 120),
  source text not null check (length(source) between 1 and 60),
  hits integer not null default 0 check (hits >= 0),
  primary key (day, event, path, source)
);
alter table public.site_traffic_daily enable row level security;
revoke all on public.site_traffic_daily from public, anon, authenticated;
grant all on public.site_traffic_daily to service_role;

-- Adds one. A day keeps at most 2,000 different rows; after that new sources count as "other",
-- so made-up links can't fill the table.
create or replace function public.svc_count_hit(p_event text, p_path text, p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  src text := p_source;
begin
  if not exists (select 1 from public.site_traffic_daily where day = today and event = p_event and path = p_path and source = src)
     and (select count(*) from public.site_traffic_daily where day = today) >= 2000 then
    src := 'other';
  end if;
  insert into public.site_traffic_daily as t (day, event, path, source, hits) values (today, p_event, p_path, src, 1)
  on conflict (day, event, path, source) do update set hits = t.hits + 1;
end;
$$;
revoke all on function public.svc_count_hit(text, text, text) from public, anon, authenticated;
grant execute on function public.svc_count_hit(text, text, text) to service_role;

-- The last p_days days: totals per day, source and page, with new accounts from the profiles table.
create or replace function public.svc_admin_traffic(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select (now() at time zone 'utc')::date - (greatest(1, least(p_days, 365)) - 1) as first_day
  ), t as (
    select * from public.site_traffic_daily, bounds where day >= first_day
  ), accounts as (
    select (created_at at time zone 'utc')::date as day, count(*) as n from public.profiles, bounds
     where (created_at at time zone 'utc')::date >= first_day group by 1
  )
  select jsonb_build_object(
    'visits', (select coalesce(sum(hits), 0) from t where event = 'visit'),
    'views', (select coalesce(sum(hits), 0) from t where event = 'view'),
    'signup_attempts', (select coalesce(sum(hits), 0) from t where event = 'signup'),
    'accounts', (select coalesce(sum(n), 0) from accounts),
    'by_source', (select coalesce(jsonb_agg(x order by x.visits desc, x.signups desc), '[]'::jsonb) from (
        select source, coalesce(sum(hits) filter (where event = 'visit'), 0) as visits, coalesce(sum(hits) filter (where event = 'signup'), 0) as signups
          from t where event in ('visit', 'signup') group by source order by 2 desc, 3 desc limit 50) x),
    'by_page', (select coalesce(jsonb_agg(x order by x.views desc), '[]'::jsonb) from (
        select path, sum(hits) as views from t where event = 'view' group by path order by 2 desc limit 50) x),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date,
          'visits', (select coalesce(sum(hits), 0) from t where t.day = d::date and event = 'visit'),
          'accounts', (select coalesce(sum(n), 0) from accounts where accounts.day = d::date)) order by d)
        from bounds, generate_series(first_day, (now() at time zone 'utc')::date, interval '1 day') d)
  );
$$;
revoke all on function public.svc_admin_traffic(integer) from public, anon, authenticated;
grant execute on function public.svc_admin_traffic(integer) to service_role;
