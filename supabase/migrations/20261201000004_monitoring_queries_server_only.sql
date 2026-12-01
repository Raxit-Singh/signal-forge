-- Monitoring queries are planned on the server (apply_query_groups, service role) from the product's keywords,
-- which are limited per plan. The old direct write grants let a workspace admin insert, re-enable or edit query
-- rows through the Data API, past the keyword limit and into the shared provider quotas. Users keep read access.
revoke insert, update, delete on public.monitoring_queries from authenticated, anon;
