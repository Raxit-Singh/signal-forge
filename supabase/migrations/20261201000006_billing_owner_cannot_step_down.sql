-- A workspace runs on its billing owner's plan (the earliest owner). An owner could promote another member to
-- owner and then step down or leave, moving the workspace onto that person's paid plan without their consent.
-- The billing owner can no longer step down or leave on their own; another owner can still take over billing by
-- changing the billing owner's role or removing them, which is their own choice.
create or replace function public.set_member_role(p_workspace_id uuid, p_user_id uuid, p_role public.workspace_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role public.workspace_role;
begin
  select role into target_role from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
  if target_role is null or not private.has_workspace_role(p_workspace_id, 'admin') then
    raise exception 'Member not found' using errcode = '42501';
  end if;
  -- Admins manage members and viewers; owners manage everyone (including making owners).
  if not private.has_workspace_role(p_workspace_id, 'owner')
     and (target_role in ('owner', 'admin') or p_role in ('owner', 'admin')) then
    raise exception 'Only an owner can change admins or owners.' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) and p_role <> 'owner' and private.billing_owner(p_workspace_id) = p_user_id then
    raise exception 'This workspace uses your plan, so you can''t step down yourself. Another owner can take over billing by changing your role.'
      using errcode = '42501';
  end if;
  update public.workspace_members set role = p_role where workspace_id = p_workspace_id and user_id = p_user_id;
end;
$$;

create or replace function public.remove_member(p_workspace_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role public.workspace_role;
  uid uuid := (select auth.uid());
begin
  select role into target_role from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
  if target_role is null then
    raise exception 'Member not found' using errcode = '42501';
  end if;
  -- Anyone may leave; removing others needs admin (members/viewers) or owner (admins/owners).
  if p_user_id <> uid then
    if not private.has_workspace_role(p_workspace_id, 'admin') then
      raise exception 'Member not found' using errcode = '42501';
    end if;
    if target_role in ('owner', 'admin') and not private.has_workspace_role(p_workspace_id, 'owner') then
      raise exception 'Only an owner can remove admins or owners.' using errcode = '42501';
    end if;
  elsif target_role = 'owner' and private.billing_owner(p_workspace_id) = uid
        and exists (select 1 from public.workspace_members m where m.workspace_id = p_workspace_id and m.role = 'owner' and m.user_id <> uid) then
    raise exception 'This workspace uses your plan, so you can''t leave it yourself. Another owner can take over billing by removing you, or you can delete the workspace.'
      using errcode = '42501';
  end if;
  delete from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
end;
$$;
