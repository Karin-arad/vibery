-- Hardening after the Phase 1 review.
-- 1. Categories ship with the schema (seed.sql only runs locally).
-- 2. The database enforces the listing/profile limits the zod schemas check, so direct REST
--    writes by a signed-in user can't store oversized or malformed data.
-- 3. Owners can't change an app's slug or set is_pwa (only the server, as service role, does).
-- 4. Profiles are readable only by their owner, or when they own a published app.

-- ---------------------------------------------------------------------------
-- 1. Categories
-- ---------------------------------------------------------------------------

insert into public.categories (slug, label_en, label_he, sort) values
  ('productivity',    'Productivity',    'פרודוקטיביות', 10),
  ('writing',         'Writing',         'כתיבה',        20),
  ('ai',              'AI',              'בינה מלאכותית', 30),
  ('education',       'Education',       'חינוך',        40),
  ('design',          'Design',          'עיצוב',        50),
  ('games',           'Games',           'משחקים',       60),
  ('health',          'Health',          'בריאות',       70),
  ('developer-tools', 'Developer tools', 'כלים למפתחים', 80),
  ('finance',         'Finance',         'פיננסים',      90),
  ('other',           'Other',           'אחר',          100)
on conflict (slug) do update
  set label_en = excluded.label_en, label_he = excluded.label_he, sort = excluded.sort;

-- ---------------------------------------------------------------------------
-- 2. Limits (mirror src/lib/listing/schema.ts)
-- ---------------------------------------------------------------------------

-- Every item is a non-null string of 1..max_len characters.
create function public.text_items_within(arr text[], max_len int) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(x is not null and char_length(x) between 1 and max_len), true)
  from unnest(arr) as u(x);
$$;

-- A storage path directly inside a "<uuid>/" folder, with no ".." anywhere.
create function public.is_media_path(p text) returns boolean
language sql
immutable
set search_path = ''
as $$
  select p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/\\]+$'
     and position('..' in p) = 0
     and char_length(p) <= 500;
$$;

-- Profile links: a JSON array of at most 5 https URL strings.
create function public.valid_profile_links(links jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(links) <> 'array' then false
    when jsonb_array_length(links) > 5 then false
    else not exists (
      select 1 from jsonb_array_elements(links) as e(v)
      where jsonb_typeof(e.v) <> 'string'
         or char_length(e.v #>> '{}') > 2048
         or (e.v #>> '{}') !~ '^https://[^[:space:]]+$'
    )
  end;
$$;

alter table public.apps
  add constraint apps_slug_len check (char_length(slug) <= 80),
  add constraint apps_name_len check (char_length(name) between 1 and 60),
  add constraint apps_tagline_len check (char_length(tagline) between 1 and 80),
  add constraint apps_description_len check (char_length(description) <= 5000),
  add constraint apps_price_text_len check (price_text is null or char_length(price_text) <= 60),
  add constraint apps_tags_valid check (cardinality(tags) <= 5 and public.text_items_within(tags, 30)),
  add constraint apps_languages_valid check (
    cardinality(app_languages) <= 7
    and app_languages <@ array['en', 'he', 'ar', 'ru', 'es', 'fr', 'de']::text[]
  ),
  add constraint apps_icon_path_valid check (icon_path is null or public.is_media_path(icon_path)),
  add constraint apps_url_len check (
    char_length(app_url) <= 2048
    and (payment_url is null or char_length(payment_url) <= 2048)
    and (source_url is null or char_length(source_url) <= 2048)
  );

alter table public.app_screenshots
  add constraint app_screenshots_path_valid check (public.is_media_path(path));

alter table public.app_translations
  add constraint app_translations_name_len check (char_length(name) between 1 and 60),
  add constraint app_translations_tagline_len check (char_length(tagline) between 1 and 80),
  add constraint app_translations_description_len check (char_length(description) <= 5000);

alter table public.profiles
  add constraint profiles_display_name_len check (char_length(display_name) <= 60),
  add constraint profiles_bio_len check (bio is null or char_length(bio) <= 300),
  add constraint profiles_links_valid check (public.valid_profile_links(links)),
  add constraint profiles_avatar_url_valid check (
    avatar_url is null or (avatar_url like 'https://%' and char_length(avatar_url) <= 2048)
  );

-- Media must live in the app owner's own folder. Applies to every role.
create function public.guard_app_media_owner() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_path text;
begin
  if tg_table_name = 'apps' then
    v_owner := new.owner_id;
    v_path := new.icon_path;
  else
    select a.owner_id into v_owner from public.apps a where a.id = new.app_id;
    v_path := new.path;
  end if;
  if v_path is not null and (v_owner is null or split_part(v_path, '/', 1) <> v_owner::text) then
    raise exception 'media must be in the app owner''s folder' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_app_media_owner() from public, anon, authenticated;

create trigger apps_guard_media_owner
  before insert or update of icon_path, owner_id on public.apps
  for each row execute function public.guard_app_media_owner();

create trigger app_screenshots_guard_media_owner
  before insert or update of path, app_id on public.app_screenshots
  for each row execute function public.guard_app_media_owner();

-- Google names can be long and avatars are not guaranteed https: clamp them so signup never
-- fails on the profile limits above.
create or replace function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avatar text := coalesce(
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    nullif(new.raw_user_meta_data ->> 'picture', '')
  );
begin
  if v_avatar is not null and (v_avatar not like 'https://%' or char_length(v_avatar) > 2048) then
    v_avatar := null;
  end if;
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      'Maker'
    ), 60),
    v_avatar
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Moderation guard: also slug (fixed after insert) and is_pwa (server-detected only)
-- ---------------------------------------------------------------------------

create or replace function public.guard_app_moderation() returns trigger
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
      if new.is_pwa then
        raise exception 'is_pwa is set by the server' using errcode = '42501';
      end if;
    else
      new.id = old.id;
      new.created_at = old.created_at;
      if new.is_promoted is distinct from old.is_promoted
         or new.status is distinct from old.status and (new.status = 'hidden' or old.status = 'hidden') then
        raise exception 'only moderators can hide, un-hide or promote apps' using errcode = '42501';
      end if;
      if new.slug is distinct from old.slug then
        raise exception 'an app''s slug never changes' using errcode = '42501';
      end if;
      if new.is_pwa is distinct from old.is_pwa then
        raise exception 'is_pwa is set by the server' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Profiles: own, or a builder with at least one published app
-- ---------------------------------------------------------------------------

drop policy "profiles are readable by everyone" on public.profiles;

-- The subquery runs under the caller's RLS on apps; status is checked explicitly because
-- owners can also read their own unpublished apps.
create policy "profiles of builders and self are readable"
  on public.profiles for select
  using (
    id = (select auth.uid())
    or exists (select 1 from public.apps a where a.owner_id = profiles.id and a.status = 'published')
  );
