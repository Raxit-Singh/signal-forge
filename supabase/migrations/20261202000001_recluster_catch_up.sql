-- Issues (feedback clusters) are regrouped in their own job. products.clustered_at records the last complete
-- regrouping, so a product whose classified feedback is newer gets regrouped again: a run cut off by the time
-- limit is retried instead of leaving the product with no issues.
alter table public.products add column if not exists clustered_at timestamptz;

create or replace function public.svc_products_awaiting_recluster(p_limit integer default 20)
returns table(product_id uuid, workspace_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.workspace_id
    from public.products p
   where p.archived_at is null and p.competitor_of is null
     and not exists (select 1 from public.ai_settings s where s.workspace_id = p.workspace_id and not s.auto_classify)
     and exists (
       select 1 from public.mentions m
        where m.product_id = p.id and m.processing_status = 'classified' and m.dedup_kind = 'original'
          and m.ai_classified_at > coalesce(p.clustered_at, '-infinity'::timestamptz))
   order by p.clustered_at nulls first
   limit greatest(1, least(coalesce(p_limit, 20), 200));
$$;
revoke all on function public.svc_products_awaiting_recluster(integer) from public, anon, authenticated;
grant execute on function public.svc_products_awaiting_recluster(integer) to service_role;

create index if not exists mentions_classified_at_idx on public.mentions (product_id, ai_classified_at desc)
  where processing_status = 'classified' and dedup_kind = 'original';
