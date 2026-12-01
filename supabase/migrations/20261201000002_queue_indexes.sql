-- Background jobs scanned the whole mentions table every minute:
--   * the AI queue listed waiting mentions across all products, newest first (no index fits that order), and
--   * the spike check filtered mentions by discovered_at, which had no index.
-- With ~100k mentions each run took 3-5 s and together they used most of the database's CPU.

-- Mentions waiting for AI, per product, newest first (the exact conditions the classifier uses).
create index if not exists mentions_ai_queue_idx on public.mentions (product_id, discovered_at desc)
  where processing_status = 'filtered' and dedup_kind = 'original'
    and relevance_status in ('relevant', 'pending', 'user_relevant') and ai_attempts < 3;

-- Recently discovered mentions (spike detection).
create index if not exists mentions_discovered_idx on public.mentions (discovered_at desc);

-- Products with mentions waiting for AI, most recent first. One short index probe per product instead of sorting
-- every waiting mention; skips workspaces that switched automatic classification off.
create or replace function public.svc_products_awaiting_classification(p_limit integer default 50)
returns table (product_id uuid, workspace_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.workspace_id
    from public.products p
    cross join lateral (
      select m.discovered_at
        from public.mentions m
       where m.product_id = p.id
         and m.processing_status = 'filtered' and m.dedup_kind = 'original'
         and m.relevance_status in ('relevant', 'pending', 'user_relevant') and m.ai_attempts < 3
       order by m.discovered_at desc
       limit 1
    ) newest
   where not exists (
     select 1 from public.ai_settings s where s.workspace_id = p.workspace_id and not s.auto_classify
   )
   order by newest.discovered_at desc
   limit greatest(1, least(coalesce(p_limit, 50), 500));
$$;

revoke all on function public.svc_products_awaiting_classification(integer) from public, anon, authenticated;
grant execute on function public.svc_products_awaiting_classification(integer) to service_role;
