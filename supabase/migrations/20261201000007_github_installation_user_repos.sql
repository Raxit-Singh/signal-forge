-- The repositories the linking GitHub user can access in an installation. A repository is chosen only from these,
-- not from everything an org-wide installation can read.
alter table public.github_installations add column if not exists user_repo_ids bigint[] not null default '{}';
