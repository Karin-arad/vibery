# Vibery

What you bake is App to you. A web-app store for indie makers.

Vibery is a catalog where makers publish the small web apps they have built, and anyone can browse, search and open them. It is built with Next.js (App Router, bilingual English/Hebrew via next-intl) on Supabase (Postgres, Auth, Storage), and deploys to Vercel.

## Prerequisites

- Node 22
- Docker (runs the local Supabase stack)
- Supabase CLI: installed as an npm devDependency, so there is nothing to install globally; use `npx supabase ...`

## Local setup

```bash
npm ci
npm run db:start          # starts the local Supabase stack in Docker and applies migrations
npx supabase db reset     # optional: rebuild the local database from migrations
cp .env.example .env.local
npx supabase status -o env   # copy the values into .env.local (see the table below)
npm run dev               # http://localhost:3000
```

## Environment variables

Defined in `.env.example`; copy it to `.env.local`.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL (`http://127.0.0.1:54321` locally). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key (`ANON_KEY` from `supabase status`; the `sb_publishable_...` key also works). |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service role key. Never expose it to the browser. |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID, read by `supabase/config.jsonc`. |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret, read by `supabase/config.jsonc`. |
| `VISITOR_HASH_SECRET` | Server-only secret that salts the anonymous visitor hash behind `/go/<slug>` open counts. Required in production (`openssl rand -hex 32`). |
| `NEXT_PUBLIC_SITE_URL` | Public origin for canonical URLs, the sitemap and structured data (falls back to the Vercel production URL). |

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server. |
| `npm run build` / `npm start` | Production build and server. |
| `npm run lint` / `npm run typecheck` | ESLint and `tsc --noEmit`. |
| `npm test` | Vitest unit and database tests (needs the local Supabase stack running). |
| `npm run e2e` | Playwright end-to-end tests; builds the app and serves it on port 3100 against the local stack. |
| `npm run db:start` | Starts the local Supabase stack. |

Playwright uses its bundled Chromium (`npx playwright install chromium`). Where that download is blocked, for example a sandbox with system Chrome, run `PW_CHANNEL=chrome npm run e2e` to use the installed Chrome instead. Some sandboxes also need `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` for Supabase commands; `npm run db:start` sets it.

## Project layout

- `src/app` - routes (`[locale]` pages, `auth`, `go/<slug>` open counter, `robots.ts`, `sitemap.ts`)
- `src/components` - shared UI components
- `src/lib` - catalog queries, listing actions and validation, Supabase clients, SEO helpers
- `src/i18n`, `messages` - next-intl setup and the English/Hebrew strings
- `supabase` - config and SQL migrations
- `tests` - Vitest tests; `e2e` - Playwright tests and fixtures
- `docs` - spec (`docs/specs`), plans (`docs/plans`) and the design system (`docs/design/DESIGN.md`)

## Deploying

Vibery runs on the Supabase free tier and Vercel Hobby.

1. Create a Supabase project, apply the migrations (`npx supabase link` then `npx supabase db push`), and set the Vercel environment variables from the table above using the hosted project's URL and keys.
2. Set `VISITOR_HASH_SECRET` (and `NEXT_PUBLIC_SITE_URL` for production).
3. Google OAuth: add the hosted Supabase callback (`https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI in Google Cloud Console, and enable the Google provider in the Supabase dashboard.
4. In Supabase Auth settings, add the production and preview URLs to the redirect allow-list (Site URL plus `https://<your-domain>/**` and the Vercel preview pattern).
5. Keep the email/password auth provider DISABLED on the hosted project. The e2e tests use it only against the local stack.

Preview deployments are not indexed: `robots.txt` disallows everything whenever `VERCEL_ENV` is not `production`.
