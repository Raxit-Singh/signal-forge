-- Starter's history window: 90 days (owner's decision, 2026-12-05). It had Pro's 365 days
-- since the 2026-10-25 pricing change, which let Starter search back 6 months or a year.
-- Only the limit changes; historical searches already started keep running as they were.
update public.plans set history_days = 90 where id = 'starter';
