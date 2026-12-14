'use server';

import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';
import type { Locale } from '@/i18n/routing';
import { detectPwa } from './pwa';
import {
  appListingSchema,
  fieldErrors,
  profileSchema,
  UUID_RE,
  translationSchema,
  type AppListing,
  type AppListingInput,
  type FieldErrors,
  type ProfileInput,
  type TranslationInput,
} from './schema';
import { slugify, uniqueSlug } from './slug';

// Every action runs as the signed-in user through the cookie-bound client, so RLS enforces
// ownership; the owner filters below only turn "not yours" into a clean notFound.

type Failure = { errors: FieldErrors };
const fail = (form: NonNullable<FieldErrors['form']>): Failure => ({ errors: { form } });

const ICON_MAX_BYTES = 2 * 1024 * 1024;
const SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024;
const BUCKET = 'app-media';

async function session() {
  const supabase = (await createServerClient()) as unknown as SupabaseClient;
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user ?? null };
}

/** A storage path inside the user's own folder, with no `..`, `.` or empty segments. */
function isOwnPath(path: string, userId: string): boolean {
  if (!path.startsWith(`${userId}/`) || path.includes('\\')) return false;
  return path.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

/** True when every path is an existing object in the user's folder within `maxBytes` (checked with their own client). */
async function filesWithin(supabase: SupabaseClient, paths: string[], maxBytes: number): Promise<boolean> {
  for (const path of paths) {
    const slash = path.lastIndexOf('/');
    const { data, error } = await supabase.storage.from(BUCKET).list(path.slice(0, slash), { limit: 100, search: path.slice(slash + 1) });
    const file = error ? undefined : data?.find((f) => f.name === path.slice(slash + 1));
    const size = (file?.metadata as { size?: number } | null | undefined)?.size;
    if (typeof size !== 'number' || size > maxBytes) return false;
  }
  return true;
}

async function validateListing(
  supabase: SupabaseClient,
  userId: string,
  input: AppListingInput,
): Promise<{ listing: AppListing } | Failure> {
  const parsed = appListingSchema.safeParse(input);
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues) };
  const listing = parsed.data;

  const errors: FieldErrors = {};
  if (!isOwnPath(listing.icon_path, userId)) errors.icon_path = 'invalid';
  if (!listing.screenshots.every((p) => isOwnPath(p, userId))) errors.screenshots = 'invalid';
  if (Object.keys(errors).length) return { errors };

  // The bucket allows 5 MB; the icon is held to 2 MB here, and both must really exist.
  if (!(await filesWithin(supabase, [listing.icon_path], ICON_MAX_BYTES))) errors.icon_path = 'invalid';
  if (!(await filesWithin(supabase, listing.screenshots, SCREENSHOT_MAX_BYTES))) errors.screenshots = 'invalid';
  if (Object.keys(errors).length) return { errors };

  const { data: category } = await supabase.from('categories').select('slug').eq('slug', listing.category).maybeSingle();
  if (!category) return { errors: { category: 'invalid' } };
  return { listing };
}

/** Every listing column, with absent optionals as null so an update clears them. */
function columns(l: AppListing) {
  return {
    name: l.name,
    tagline: l.tagline,
    description: l.description,
    category: l.category,
    tags: l.tags,
    icon_path: l.icon_path,
    app_url: l.app_url,
    price_type: l.price_type,
    price_text: l.price_type === 'free' ? null : (l.price_text ?? null),
    payment_url: l.price_type === 'free' ? null : (l.payment_url ?? null),
    app_languages: l.app_languages,
    source_url: l.source_url ?? null,
    content_lang: l.content_lang,
  };
}

/**
 * Owners can't set is_pwa (the database rejects it for user roles, so a direct REST write can't
 * claim the badge). The server sets it from its own detectPwa result, with the service role,
 * on this one column of an app the caller was just shown to own.
 */
async function setIsPwa(appId: string, ownerId: string, isPwa: boolean) {
  const { error } = await createAdminClient().from('apps').update({ is_pwa: isPwa }).eq('id', appId).eq('owner_id', ownerId);
  if (error) console.error('is_pwa update failed', error.message);
}

const screenshotRows = (appId: string, paths: string[]) => paths.map((path, position) => ({ app_id: appId, path, position }));

/** Removes files from the user's own folder (storage RLS allows owners to delete their files). */
async function removeFiles(supabase: SupabaseClient, userId: string, paths: (string | null)[]) {
  const own = [...new Set(paths.filter((p): p is string => !!p && isOwnPath(p, userId)))];
  if (!own.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(own);
  if (error) console.error('app-media cleanup failed', error.message);
}

type OwnApp = { id: string; slug: string; icon_path: string | null; content_lang: Locale; status: string; app_screenshots: { path: string }[] };

async function ownApp(supabase: SupabaseClient, userId: string, id: string): Promise<OwnApp | null> {
  if (!UUID_RE.test(id)) return null;
  const { data } = await supabase
    .from('apps')
    .select('id, slug, icon_path, content_lang, status, app_screenshots ( path )')
    .eq('id', id)
    .eq('owner_id', userId)
    .maybeSingle();
  return (data as OwnApp | null) ?? null;
}

/** Publishes a new listing straight away. Returns its id and slug, or field errors. */
export async function createApp(input: AppListingInput): Promise<{ id: string; slug: string } | Failure> {
  const { supabase, user } = await session();
  if (!user) return fail('signedOut');
  const valid = await validateListing(supabase, user.id, input);
  if ('errors' in valid) return valid;
  const { listing } = valid;

  const isPwa = await detectPwa(listing.app_url);
  const exists = async (slug: string) =>
    Boolean((await supabase.from('apps').select('id').eq('slug', slug).maybeSingle()).data);
  let slug = await uniqueSlug(listing.name, exists);

  let app: { id: string; slug: string } | null = null;
  for (let attempt = 0; attempt < 5 && !app; attempt++) {
    const { data, error } = await supabase
      .from('apps')
      .insert({ ...columns(listing), owner_id: user.id, slug, status: 'published' })
      .select('id, slug')
      .single();
    if (data) app = data;
    // A slug we can't see (someone's unpublished app) or a concurrent insert: try a fresh one.
    else if (error?.code === '23505') slug = `${slugify(listing.name)}-${randomUUID().slice(0, 6)}`;
    else return fail('saveFailed');
  }
  if (!app) return fail('saveFailed');

  const { error: shotError } = await supabase.from('app_screenshots').insert(screenshotRows(app.id, listing.screenshots));
  if (shotError) {
    await supabase.from('apps').delete().eq('id', app.id);
    return fail('saveFailed');
  }
  if (isPwa) await setIsPwa(app.id, user.id, true);
  return app;
}

/** Saves the owner's changes. The slug never changes, so links keep working. */
export async function updateApp(id: string, input: AppListingInput): Promise<{ id: string; slug: string } | Failure> {
  const { supabase, user } = await session();
  if (!user) return fail('signedOut');
  const valid = await validateListing(supabase, user.id, input);
  if ('errors' in valid) return valid;
  const { listing } = valid;
  const before = await ownApp(supabase, user.id, id);
  if (!before) return fail('notFound');

  const isPwa = await detectPwa(listing.app_url);
  const { data, error } = await supabase
    .from('apps')
    .update(columns(listing))
    .eq('id', id)
    .eq('owner_id', user.id)
    .select('id, slug');
  if (error) return fail('saveFailed');
  if (!data?.length) return fail('notFound');
  await setIsPwa(id, user.id, isPwa);

  // Insert the new rows first, then drop the old ones, so a failure never leaves the app without screenshots.
  const { data: oldRows, error: oldError } = await supabase.from('app_screenshots').select('id').eq('app_id', id);
  // Without the old ids they could never be dropped, and the app would keep both sets.
  if (oldError || !oldRows) return fail('saveFailed');
  const oldIds = oldRows.map((r: { id: string }) => r.id);
  const { data: added, error: insError } = await supabase
    .from('app_screenshots')
    .insert(screenshotRows(id, listing.screenshots))
    .select('id');
  if (insError || !added) return fail('saveFailed');
  if (oldIds.length) {
    const { error: delError } = await supabase.from('app_screenshots').delete().in('id', oldIds);
    if (delError) {
      await supabase.from('app_screenshots').delete().in('id', added.map((r: { id: string }) => r.id));
      return fail('saveFailed');
    }
  }

  // A translation in the listing's new own language would never be shown again.
  if (listing.content_lang !== before.content_lang) {
    await supabase.from('app_translations').delete().eq('app_id', id).eq('locale', listing.content_lang);
  }

  const kept = new Set([listing.icon_path, ...listing.screenshots]);
  const old = [before.icon_path, ...before.app_screenshots.map((s) => s.path)];
  await removeFiles(supabase, user.id, old.filter((p) => p && !kept.has(p)));
  return { id, slug: before.slug };
}

/** Publishes or unpublishes the owner's app. Hidden (moderated) apps can't be changed here. */
export async function setAppStatus(id: string, status: 'published' | 'unpublished'): Promise<{ ok: true } | Failure> {
  if (status !== 'published' && status !== 'unpublished') return fail('invalid');
  const { supabase, user } = await session();
  if (!user) return fail('signedOut');
  if (!UUID_RE.test(id)) return fail('notFound');
  const { data, error } = await supabase.from('apps').update({ status }).eq('id', id).eq('owner_id', user.id).select('id');
  if (error) return fail('saveFailed');
  if (!data?.length) return fail('notFound');
  return { ok: true };
}

/** Deletes the owner's app, then its icon and screenshots from storage. */
export async function deleteApp(id: string): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await session();
  if (!user) return fail('signedOut');
  const app = await ownApp(supabase, user.id, id);
  if (!app) return fail('notFound');
  const { data, error } = await supabase.from('apps').delete().eq('id', id).eq('owner_id', user.id).select('id');
  if (error) return fail('saveFailed');
  if (!data?.length) return fail('notFound');
  await removeFiles(supabase, user.id, [app.icon_path, ...app.app_screenshots.map((s) => s.path)]);
  return { ok: true };
}

/**
 * Saves the listing's text in its other language (shown on that locale's pages).
 * All-empty fields remove the translation.
 */
export async function saveTranslation(appId: string, locale: Locale, input: TranslationInput): Promise<{ ok: true } | Failure> {
  if (locale !== 'en' && locale !== 'he') return fail('invalid');
  const { supabase, user } = await session();
  if (!user) return fail('signedOut');
  const app = await ownApp(supabase, user.id, appId);
  if (!app) return fail('notFound');
  if (locale === app.content_lang) return fail('sameLanguage');

  const blank = (v: unknown) => typeof v !== 'string' || v.trim() === '';
  if (blank(input.name) && blank(input.tagline) && blank(input.description)) {
    const { error } = await supabase.from('app_translations').delete().eq('app_id', appId).eq('locale', locale);
    return error ? fail('saveFailed') : { ok: true };
  }

  const parsed = translationSchema.safeParse(input);
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues) };
  const { error } = await supabase
    .from('app_translations')
    .upsert({ app_id: appId, locale, ...parsed.data }, { onConflict: 'app_id,locale' });
  return error ? fail('saveFailed') : { ok: true };
}

/** Updates the signed-in user's builder profile. */
export async function updateProfile(input: ProfileInput): Promise<{ ok: true } | Failure> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues, ['links']) };
  const { supabase, user } = await session();
  if (!user) return fail('signedOut');
  const { display_name, bio, links } = parsed.data;
  const { data, error } = await supabase
    .from('profiles')
    .update({ display_name, bio: bio || null, links })
    .eq('id', user.id)
    .select('id');
  if (error) return fail('saveFailed');
  if (!data?.length) return fail('notFound');
  return { ok: true };
}
