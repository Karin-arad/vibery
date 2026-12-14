-- Owner dashboard: usage of the signed-in user's own apps (any status) without exposing
-- app_opens/app_stats to clients. SECURITY DEFINER, filtered to auth.uid().

create function public.my_app_stats()
returns table (app_id uuid, opens_total bigint, opens_30d bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    a.id,
    count(o.app_id),
    count(o.app_id) filter (where o.day >= (now() at time zone 'utc')::date - 29)
  from public.apps a
  left join public.app_opens o on o.app_id = a.id
  where a.owner_id = (select auth.uid())
  group by a.id;
$$;

-- Supabase grants execute on new functions to anon by default; owners only.
revoke all on function public.my_app_stats() from public, anon;
grant execute on function public.my_app_stats() to authenticated;
