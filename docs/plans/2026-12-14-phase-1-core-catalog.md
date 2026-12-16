# Phase 1: Core Catalog — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working bilingual web-app catalog where anyone signed in with Google can publish an app listing immediately, and anyone can browse, search, open apps and see usage counts.

**Architecture:** Next.js App Router renders all public pages on the server (SEO). Supabase holds Postgres data with Row Level Security, Google auth and the `app-media` storage bucket. Writes go through Next.js server actions validated by one shared zod schema. Opens go through a `/go/[slug]` redirect route that records one hashed visit per visitor per day.

**Tech Stack:** Next.js 16, TypeScript (strict), Tailwind CSS 4, next-intl 4, @supabase/supabase-js 2 + @supabase/ssr, zod 4, Vitest 5, Playwright 1.66, Supabase CLI (local stack in Docker).

**Spec:** `/mnt/project-files/specs/2026-12-14-web-app-store-design.md` (read it; this plan argues from it). Roadmap: `/mnt/project-files/plans/2026-12-14-roadmap.md`.

## Global Constraints

- Locales `en` (default) and `he`; URLs `/en/...` and `/he/...`; `/` picks by `Accept-Language`, falling back to `en`.
- `he` pages render `<html lang="he" dir="rtl">`; use logical CSS (`ms-`, `me-`, `start`, `end`), never `left`/`right`.
- Browsing requires no account. Publishing requires Google sign-in. Any signed-in user can publish (no separate builder role).
- A listing is published immediately on submit. No approval queue.
- Listing fields — required: name (≤60 chars, my call), tagline (≤80 chars), description, one category, icon, 1–6 screenshots, app URL (`https:` only), price type `free | paid | freemium`. Optional: up to 5 tags, price text, payment URL (`https:`), app languages, source URL.
- The store never processes payments; paid apps only show price text and link out.
- Usage count = opens via `/go/[slug]`, max one per visitor per app per UTC day, known bots excluded. Shown rounded and only from 10 up.
- "Popular" sorts by unique visitors in the last 30 days.
- Categories (seed): productivity, writing, ai, education, design, games, health, developer-tools, finance, other — with en/he labels.
- UI is built from `docs/DESIGN.md` tokens and components (Phase 0). No colors or fonts invented outside it.
- Leave room for ads: `apps.is_promoted boolean default false`, unused in Phase 1 UI.
- No secret ever reaches the client; the service-role key is server-only.

## Review Focus

1. **Hebrew search** — a Hebrew query matches Hebrew listing text (Postgres `simple` config + trigram, no English stemming on Hebrew). Test in Task 6.
2. **Hostile or broken app URLs** — `javascript:`, `http:`, `data:`, malformed URLs are rejected at validation and never rendered as links. Test in Task 3.
3. **Mixed-direction content** — a Hebrew-only listing on an `/en` page renders its text block with `dir="auto"` so it reads correctly. Test in Task 7.
4. **Repeat clicks and bots** — ten opens by one visitor in a day count once; a Googlebot UA counts zero; it still redirects. Test in Task 5.
5. **Removed listings** — an unpublished or deleted app returns 404 on its page and on `/go/[slug]` (never redirects). Test in Tasks 5 and 7.

---

### Task 1: Project scaffold with bilingual routing

**Files:**
- Create: `package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`, `.env.example`
- Create: `src/i18n/routing.ts`, `src/i18n/request.ts`, `src/middleware.ts`
- Create: `src/app/[locale]/layout.tsx`, `src/app/[locale]/page.tsx` (placeholder home)
- Create: `messages/en.json`, `messages/he.json`
- Test: `e2e/locale.spec.ts`

**Interfaces:**
- Produces: `type Locale = 'en' | 'he'`, `routing` (`locales: ['en','he']`, `defaultLocale: 'en'`), `getDirection(locale: Locale): 'ltr' | 'rtl'` in `src/i18n/routing.ts`; `npm run test` (Vitest), `npm run e2e` (Playwright), `npm run db:start` (`supabase start`).

- [ ] **Step 1:** Scaffold with `npx create-next-app@latest` (TypeScript, App Router, Tailwind, `src/`), add next-intl, vitest, @playwright/test. `git init`, first commit.
- [ ] **Step 2: Write failing e2e tests** in `e2e/locale.spec.ts`:
  - `he page is rtl`: goto `/he` → `html[lang="he"][dir="rtl"]`.
  - `en page is ltr`: goto `/en` → `html[lang="en"][dir="ltr"]`.
  - `root redirects by Accept-Language`: request `/` with `Accept-Language: he-IL` → URL ends `/he`; with `fr-FR` → ends `/en`.
- [ ] **Step 3:** Run `npm run e2e -- locale` → FAIL.
- [ ] **Step 4:** Implement routing, middleware and layout that sets `lang`/`dir` from `getDirection`.
- [ ] **Step 5:** Run `npm run e2e -- locale` → PASS. Unit test `getDirection('he') === 'rtl'` passes in `npm run test`.
- [ ] **Step 6:** Commit `feat: bilingual scaffold`.

### Task 2: Database schema, RLS and seed

**Files:**
- Create: `supabase/config.toml` (via `supabase init`), `supabase/migrations/0001_core.sql`, `supabase/seed.sql`
- Create: `src/lib/supabase/server.ts`, `src/lib/supabase/browser.ts`, `src/lib/supabase/admin.ts` (service role, server-only)
- Create: `src/lib/db/types.ts` (generated: `supabase gen types typescript --local`)
- Test: `tests/db/rls.test.ts`, `tests/helpers/db.ts`

**Interfaces:**
- Produces tables:
  - `profiles(id uuid pk → auth.users, display_name text, avatar_url text, bio text, links jsonb default '[]', created_at)`; trigger `on_auth_user_created` inserts a profile from Google metadata.
  - `categories(slug text pk, label_en text, label_he text, sort int)`.
  - `apps(id uuid pk, owner_id uuid → profiles, slug text unique, name text, tagline text, description text, category text → categories, tags text[], icon_path text, app_url text, price_type text check in ('free','paid','freemium'), price_text text, payment_url text, app_languages text[], source_url text, content_lang text check in ('en','he'), is_pwa boolean default false, status text check in ('published','unpublished','hidden') default 'published', is_promoted boolean default false, search tsvector generated, created_at, updated_at)`.
  - `app_screenshots(id uuid pk, app_id → apps on delete cascade, path text, position int)`.
  - `app_translations(app_id, locale text, name, tagline, description, pk(app_id, locale))` — optional second-language content.
  - Storage bucket `app-media` (public read; write only under `{auth.uid()}/...`).
- Produces helpers: `createServerClient()`, `createBrowserClient()`, `createAdminClient()`; test helper `signInAs(email): Promise<SupabaseClient>`, `anonClient()`.
- RLS: anyone selects `apps` where `status='published'`; owner selects/updates/deletes own rows; insert only with `owner_id = auth.uid()`; nobody but service role sets `status='hidden'` or `is_promoted`.

- [ ] **Step 1: Write failing tests** in `tests/db/rls.test.ts` (against `supabase start`):
  - `anon reads published apps but not unpublished`.
  - `anon cannot insert an app`.
  - `user inserts own app; insert with another owner_id fails`.
  - `user cannot update someone else's app`.
  - `owner cannot set status to hidden or is_promoted to true`.
  - `signup creates a profile row`.
  - `seed has 10 categories with he labels`.
- [ ] **Step 2:** `npm run test -- rls` → FAIL.
- [ ] **Step 3:** Write migration, seed and clients. Use column-level privileges or a `before update` trigger to block owner changes to `status='hidden'` and `is_promoted`. `search` = `setweight(to_tsvector('simple', name),'A') || setweight(to_tsvector('simple', tagline),'B') || setweight(to_tsvector('simple', description),'C')`; GIN index on it; `pg_trgm` GIN index on `name`.
- [ ] **Step 4:** `supabase db reset && npm run test -- rls` → PASS.
- [ ] **Step 5:** Commit `feat: core schema with RLS`.

### Task 3: Listing validation schema

**Files:**
- Create: `src/lib/listing/schema.ts`, `src/lib/listing/slug.ts`
- Test: `tests/listing/schema.test.ts`, `tests/listing/slug.test.ts`

**Interfaces:**
- Produces: `appListingSchema` (zod) and `type AppListingInput = z.infer<typeof appListingSchema>`; `httpsUrl` (zod refinement, reused for `payment_url`, `source_url`); `slugify(name: string): string`; `uniqueSlug(name: string, exists: (s: string) => Promise<boolean>): Promise<string>`.

- [ ] **Step 1: Write failing tests:**
  - Accepts a full valid listing.
  - Rejects tagline of 81 chars; accepts 80. Rejects name of 61; accepts 60.
  - Rejects 0 and 7 screenshots; accepts 1 and 6. Rejects 6 tags; accepts 5.
  - Rejects `app_url` values `http://a.com`, `javascript:alert(1)`, `data:text/html,x`, `not a url`; accepts `https://a.com/x`.
  - Rejects `price_type: 'cheap'`. Accepts missing `price_text` when `free`.
  - `slugify('My App!')==='my-app'`; `slugify('כתיבה חכמה')` returns a non-empty URL-safe slug (transliterate or fallback `app-<6 random base36>`); `uniqueSlug` appends `-2`, `-3` on collision.
- [ ] **Step 2:** `npm run test -- listing` → FAIL.
- [ ] **Step 3:** Implement. `httpsUrl` parses with `new URL()` and requires `protocol === 'https:'`.
- [ ] **Step 4:** `npm run test -- listing` → PASS.
- [ ] **Step 5:** Commit `feat: listing validation`.

### Task 4: Google sign-in and session

**Files:**
- Create: `src/app/[locale]/sign-in/page.tsx`, `src/app/auth/callback/route.ts`, `src/lib/auth/session.ts`, `src/components/SignInButton.tsx`
- Modify: `src/middleware.ts` (refresh Supabase session alongside next-intl)
- Test: `tests/auth/session.test.ts`, `e2e/auth.spec.ts`

**Interfaces:**
- Consumes: `createServerClient()` (Task 2).
- Produces: `getUser(): Promise<User | null>`, `requireUser(locale: Locale, next: string): Promise<User>` (redirects to `/{locale}/sign-in?next=...`).

- [ ] **Step 1: Write failing tests:**
  - e2e `protected page redirects to sign-in`: goto `/en/me` signed out → URL `/en/sign-in?next=%2Fen%2Fme`.
  - e2e `sign-in page shows Google button` in en and he.
  - unit `requireUser rejects open redirect`: `next=https://evil.com` is replaced with `/{locale}`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `signInWithOAuth({ provider: 'google', options: { redirectTo: <origin>/auth/callback?next=... } })`; callback exchanges code and redirects to a same-origin `next` only. Local dev: configure Google provider in `supabase/config.toml` with env `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (document in `.env.example`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: google sign-in`.

### Task 5: Open-redirect counter and display rounding

**Files:**
- Create: `supabase/migrations/0002_opens.sql`, `src/app/go/[slug]/route.ts`, `src/lib/usage/visitor.ts`, `src/lib/usage/bots.ts`, `src/lib/usage/display.ts`
- Test: `tests/usage/display.test.ts`, `tests/usage/bots.test.ts`, `tests/usage/go-route.test.ts`

**Interfaces:**
- Consumes: `createAdminClient()` (Task 2).
- Produces:
  - Table `app_opens(app_id uuid, visitor_hash text, day date, primary key(app_id, visitor_hash, day))`, RLS: no direct access.
  - View `app_stats(app_id, opens_total bigint, visitors_30d bigint)`.
  - `visitorHash(ip: string, userAgent: string, day: string, secret: string): string` (sha256 hex).
  - `isBot(userAgent: string): boolean`.
  - `displayCount(n: number): string | null`.

- [ ] **Step 1: Write failing tests:**
  - `displayCount`: 0→null, 9→null, 10→"10+", 49→"10+", 50→"50+", 99→"50+", 100→"100+", 499→"100+", 500→"500+", 1000→"1K+", 4999→"1K+", 5000→"5K+", 10000→"10K+", 50000→"50K+", 100000→"100K+". (Thresholds 10, 50, 100, 500, then 1-5 per power of ten.)
  - `isBot` true for Googlebot, bingbot, `curl/8`, empty UA; false for a Chrome desktop UA and Safari iOS UA.
  - go route: published app → 302 to `app_url`; same IP+UA 10 times → `app_opens` has 1 row; Googlebot UA → 302 but 0 rows; unpublished app → 404; unknown slug → 404.
- [ ] **Step 2:** `npm run test -- usage` → FAIL.
- [ ] **Step 3:** Implement. Insert with `on conflict do nothing`. Secret from env `VISITOR_HASH_SECRET`. IP from `x-forwarded-for` first entry. Redirect after insert; an insert error must not block the redirect.
- [ ] **Step 4:** `npm run test -- usage` → PASS.
- [ ] **Step 5:** Commit `feat: usage counter`.

### Task 6: Search and browse query

**Files:**
- Create: `src/lib/catalog/search.ts`
- Test: `tests/catalog/search.test.ts`

**Interfaces:**
- Consumes: `app_stats` (Task 5), tables (Task 2).
- Produces: `searchApps(params: SearchParams): Promise<{ items: AppCard[]; total: number }>` with
  `SearchParams = { q?: string; category?: string; price?: 'free'|'paid'|'freemium'; lang?: 'en'|'he'; sort?: 'popular'|'new'|'top'; page?: number }` (page size 24) and
  `AppCard = { slug; name; tagline; iconUrl; category; priceType; priceText; contentLang; usage: string | null; ratingAvg: number | null; ratingCount: number }`.
  `ratingAvg` is `null` and `ratingCount` 0 in Phase 1; `sort: 'top'` falls back to `new` until Phase 2.

- [ ] **Step 1: Write failing tests** (seed fixtures in the test):
  - Hebrew query `כתיבה` finds an app whose Hebrew description contains `כתיבה`.
  - English prefix `writ` finds "Writing Buddy" (trigram/prefix).
  - Filters by category, price and lang combine (AND).
  - `sort: 'popular'` orders by `visitors_30d` desc; opens older than 30 days don't count.
  - `sort: 'new'` orders by `created_at` desc. Hidden and unpublished apps never appear.
  - Page 2 returns items 25–48; `total` is correct.
- [ ] **Step 2:** `npm run test -- search` → FAIL.
- [ ] **Step 3:** Implement as a Postgres function `search_apps(...)` (migration `0003_search.sql`) called via RPC; match `search @@ websearch_to_tsquery('simple', q) OR name % q OR name ilike q || '%'`.
- [ ] **Step 4:** `npm run test -- search` → PASS.
- [ ] **Step 5:** Commit `feat: catalog search`.

### Task 7: Public pages — home, browse, app page, builder page, SEO

**Files:**
- Create: `src/app/[locale]/page.tsx` (home: new / popular / categories sections; hero slot left as a static placeholder for Phase 3), `src/app/[locale]/apps/page.tsx` (browse with filters in URL query), `src/app/[locale]/apps/[slug]/page.tsx`, `src/app/[locale]/builders/[id]/page.tsx`
- Create: `src/components/AppCard.tsx`, `src/components/Filters.tsx`, `src/components/OpenButton.tsx`, `src/components/InstallHelp.tsx`
- Create: `src/app/sitemap.ts`, `src/app/robots.ts`, `src/app/[locale]/apps/[slug]/opengraph-image.tsx`
- Create: `src/lib/catalog/app.ts`
- Test: `e2e/public-pages.spec.ts`, `tests/catalog/app.test.ts`

**Interfaces:**
- Consumes: `searchApps` (Task 6), `displayCount` (Task 5), `docs/DESIGN.md` components.
- Produces: `getAppBySlug(slug: string, locale: Locale): Promise<AppDetail | null>` (applies `app_translations` for `locale` when present, else original content with `contentLang`); `appJsonLd(app: AppDetail): object` (schema.org `SoftwareApplication`, `offers.price` "0" for free).

- [ ] **Step 1: Write failing tests:**
  - e2e browse: `/en/apps?category=writing&price=free` shows only matching cards; filters persist in URL.
  - e2e app page shows name, tagline, screenshots, price, usage (hidden below 10), "Open" linking to `/go/<slug>`, builder link.
  - e2e Hebrew-only listing on `/en/apps/<slug>`: description element has `dir="auto"`.
  - e2e PWA app shows "How to install" with browser-specific steps; non-PWA shows none.
  - e2e unpublished app page → 404.
  - e2e `/en/apps/<slug>` has `<link rel="alternate" hreflang="he">`, a `<script type="application/ld+json">` with `"@type":"SoftwareApplication"`, and `og:image`.
  - unit `appJsonLd` for a paid app includes `offers.priceCurrency` only when price text parses; free → price "0".
  - `sitemap.xml` lists every published app in both locales and omits unpublished.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement as server components. `is_pwa` is set at submit time (Task 8). Build cards and layout from `docs/DESIGN.md`.
- [ ] **Step 4:** Run → PASS. Check both locales on a 390px viewport in Playwright: no horizontal scroll.
- [ ] **Step 5:** Commit `feat: public catalog pages`.

### Task 8: Submit, edit and manage apps

**Files:**
- Create: `src/app/[locale]/me/page.tsx` (my apps with usage + status), `src/app/[locale]/me/apps/new/page.tsx`, `src/app/[locale]/me/apps/[id]/edit/page.tsx`, `src/app/[locale]/me/profile/page.tsx`
- Create: `src/lib/listing/actions.ts`, `src/lib/listing/pwa.ts`, `src/components/ListingForm.tsx`, `src/components/ImageUpload.tsx`
- Test: `tests/listing/actions.test.ts`, `tests/listing/pwa.test.ts`, `e2e/submit.spec.ts`

**Interfaces:**
- Consumes: `appListingSchema`, `uniqueSlug` (Task 3), `requireUser` (Task 4), `app-media` bucket (Task 2).
- Produces: server actions `createApp(input: AppListingInput): Promise<{ slug: string } | { errors: FieldErrors }>`, `updateApp(id: string, input: AppListingInput)`, `setAppStatus(id: string, status: 'published' | 'unpublished')`, `deleteApp(id: string)`, `updateProfile(input: ProfileInput)`, `saveTranslation(appId: string, locale: Locale, input: { name; tagline; description })` (optional second-language version, shown as an "Add the other language" section in the form); `detectPwa(appUrl: string): Promise<boolean>`.

- [ ] **Step 1: Write failing tests:**
  - `createApp` with valid input publishes immediately and returns a slug; the app appears in `searchApps`.
  - `createApp` with invalid input returns field errors and writes nothing.
  - `updateApp` by a non-owner fails; `deleteApp` removes screenshots from storage.
  - `detectPwa` true when the page links a manifest with `name` and `icons` (mock fetch), false on no manifest, timeout (3s) or non-200 — never throws.
  - e2e: signed-in user fills the form in Hebrew, sees a preview, publishes, lands on the new app page.
  - e2e: form shows field errors inline in the current locale.
  - `saveTranslation` for `locale === content_lang` is rejected; a saved `he` translation is what `getAppBySlug(slug,'he')` returns.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Images upload from the browser to `app-media/{uid}/{uuid}.{ext}` (png/jpg/webp, ≤2 MB icon, ≤5 MB screenshot), paths sent to the action. `detectPwa` runs inside `createApp`/`updateApp`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: submit and manage apps`.

### Task 9: Preview deployment (checkpoint with Karin)

**Files:**
- Create: `README.md` (local setup, env vars, scripts), `.github/workflows/ci.yml` (lint, typecheck, `npm run test` against `supabase start`, `npm run e2e`)

- [ ] **Step 1:** CI workflow runs green on a PR.
- [ ] **Step 2:** **Ask Karin before creating cloud resources.** On her yes: create a Supabase project (free tier) and a Vercel project (Hobby), apply migrations, set env vars, configure Google OAuth redirect URLs.
- [ ] **Step 3:** Deploy a preview (not on her subdomain, not indexed: `robots` disallows all when `VERCEL_ENV !== 'production'`). Verify: sign in, publish a test app, open it, count increments once.
- [ ] **Step 4:** Send Karin the preview link. Phase 1 is done when she has clicked through it.
