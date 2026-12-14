-- Open-redirect usage counter: one row per (app, hashed visitor, UTC day).

create table public.app_opens (
  app_id uuid not null references public.apps (id) on delete cascade,
  visitor_hash text not null,
  day date not null,
  primary key (app_id, visitor_hash, day)
);

create index app_opens_app_id_day_idx on public.app_opens (app_id, day);

-- RLS on with no policies: no direct client access. Only the service role (bypasses RLS) writes.
alter table public.app_opens enable row level security;
revoke all on public.app_opens from anon, authenticated;

create view public.app_stats
with (security_invoker = true)
as
select
  a.id as app_id,
  (select count(*) from public.app_opens o where o.app_id = a.id) as opens_total,
  (
    select count(distinct o.visitor_hash)
    from public.app_opens o
    where o.app_id = a.id
      and o.day >= (now() at time zone 'utc')::date - 29
  ) as visitors_30d
from public.apps a;

-- Not readable by clients; only the service role and later SECURITY DEFINER functions.
revoke all on public.app_stats from anon, authenticated;
