-- Vibery core schema: profiles, categories, apps, screenshots, translations, storage.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  bio text,
  links jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are readable by everyone"
  on public.profiles for select using (true);

create policy "users update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Profiles are created only by the signup trigger below (no insert/delete policy).
create function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      'Maker'
    ),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
      nullif(new.raw_user_meta_data ->> 'picture', '')
    )
  );
  return new;
end;
$$;

-- Clients may not forge or change created_at / id on profiles.
create function public.guard_profile_immutable() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.created_at = now();
    else
      new.id = old.id;
      new.created_at = old.created_at;
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_immutable
  before insert or update on public.profiles
  for each row execute function public.guard_profile_immutable();

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------

create table public.categories (
  slug text primary key,
  label_en text not null,
  label_he text not null,
  sort int not null default 0
);

alter table public.categories enable row level security;

create policy "categories are readable by everyone"
  on public.categories for select using (true);

-- ---------------------------------------------------------------------------
-- apps
-- ---------------------------------------------------------------------------

create table public.apps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  tagline text not null,
  description text not null default '',
  category text not null references public.categories (slug),
  tags text[] not null default '{}',
  icon_path text,
  app_url text not null check (app_url like 'https://%'),
  price_type text not null check (price_type in ('free', 'paid', 'freemium')),
  price_text text,
  payment_url text check (payment_url is null or payment_url like 'https://%'),
  app_languages text[] not null default '{}',
  source_url text check (source_url is null or source_url like 'https://%'),
  content_lang text not null check (content_lang in ('en', 'he')),
  is_pwa boolean not null default false,
  status text not null default 'published' check (status in ('published', 'unpublished', 'hidden')),
  is_promoted boolean not null default false,
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(tagline, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index apps_search_idx on public.apps using gin (search);
create index apps_name_trgm_idx on public.apps using gin (name extensions.gin_trgm_ops);
create index apps_owner_idx on public.apps (owner_id);
create index apps_category_status_idx on public.apps (category, status);

create trigger apps_set_updated_at
  before update on public.apps
  for each row execute function public.set_updated_at();

-- Only privileged roles (service_role, postgres, supabase_admin) may hide an app,
-- promote it, or change a hidden app's status. Runs as the invoker, so
-- current_user is the role PostgREST switched to and cannot be spoofed by clients.
create function public.guard_app_moderation() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.created_at = now();
      if new.status = 'hidden' or new.is_promoted then
        raise exception 'only moderators can hide or promote apps' using errcode = '42501';
      end if;
    else
      new.id = old.id;
      new.created_at = old.created_at;
      if new.is_promoted is distinct from old.is_promoted
         or new.status is distinct from old.status and (new.status = 'hidden' or old.status = 'hidden') then
        raise exception 'only moderators can hide, un-hide or promote apps' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger apps_guard_moderation
  before insert or update on public.apps
  for each row execute function public.guard_app_moderation();

alter table public.apps enable row level security;

create policy "published apps are readable by everyone"
  on public.apps for select using (status = 'published');

create policy "owners read their own apps"
  on public.apps for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "users insert apps they own"
  on public.apps for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "owners update their own apps"
  on public.apps for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "owners delete their own apps"
  on public.apps for delete to authenticated
  using (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- app_screenshots
-- ---------------------------------------------------------------------------

create table public.app_screenshots (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps (id) on delete cascade,
  path text not null,
  position int not null default 0
);

create index app_screenshots_app_idx on public.app_screenshots (app_id, position);

alter table public.app_screenshots enable row level security;

-- The subquery runs under the caller's RLS on apps, so a row is readable
-- exactly when its app is readable.
create policy "screenshots are readable when the app is"
  on public.app_screenshots for select
  using (exists (select 1 from public.apps a where a.id = app_id));

create policy "owners insert screenshots"
  on public.app_screenshots for insert to authenticated
  with check (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())));

create policy "owners update screenshots"
  on public.app_screenshots for update to authenticated
  using (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())));

create policy "owners delete screenshots"
  on public.app_screenshots for delete to authenticated
  using (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- app_translations
-- ---------------------------------------------------------------------------

create table public.app_translations (
  app_id uuid not null references public.apps (id) on delete cascade,
  locale text not null check (locale in ('en', 'he')),
  name text not null,
  tagline text not null,
  description text not null default '',
  primary key (app_id, locale)
);

alter table public.app_translations enable row level security;

create policy "translations are readable when the app is"
  on public.app_translations for select
  using (exists (select 1 from public.apps a where a.id = app_id));

create policy "owners insert translations"
  on public.app_translations for insert to authenticated
  with check (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())));

create policy "owners update translations"
  on public.app_translations for update to authenticated
  using (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())));

create policy "owners delete translations"
  on public.app_translations for delete to authenticated
  using (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- Defense in depth: anon never needs write privileges on these tables.
-- ---------------------------------------------------------------------------

revoke insert, update, delete, truncate on
  public.profiles, public.categories, public.apps,
  public.app_screenshots, public.app_translations
from anon;

revoke insert, delete, truncate on public.profiles from authenticated;
revoke insert, update, delete, truncate on public.categories from authenticated;

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket, writes only under "<auth.uid()>/..."
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-media', 'app-media', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

-- Update/delete (and upsert) only match rows the caller can SELECT, so owners need this.
create policy "app-media: owners read their files"
  on storage.objects for select to authenticated
  using (bucket_id = 'app-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "app-media: owners upload to their folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'app-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "app-media: owners update their files"
  on storage.objects for update to authenticated
  using (bucket_id = 'app-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'app-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "app-media: owners delete their files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'app-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
