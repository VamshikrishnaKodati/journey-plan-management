# Deployment and mobile client

The application is deployed on the Vercel free tier with a Neon PostgreSQL database. The Expo React Native client in `mobile/` uses the same API.

## Live application

| Item | Value |
| --- | --- |
| Web application | https://journey-plan-management.vercel.app |
| Health check | https://journey-plan-management.vercel.app/api/health |
| Vercel project | `journey-plan-management` |
| Vercel team | `vamshi-krishnas-projects-3ba4d33a` |
| Function region | `sin1` (Singapore) |
| Database | Neon PostgreSQL 17, project `journey-plan`, region `aws-ap-southeast-1`, database `journey_plan`, role `journey` |

Demo accounts are listed in the [README](../README.md#run-locally). The password is public demonstration data, not a production secret.

## Architecture

```mermaid
flowchart LR
  Browser[Administrator and salesperson browsers] --> CDN[Vercel static CDN]
  Browser --> API[Vercel Function api/index.mjs]
  Phone[Expo React Native client] --> API
  API --> Pool[pg connection pool]
  Pool --> Neon[(Neon PostgreSQL)]
  Browser <--> IndexedDB[(IndexedDB plans and outbox)]
```

- `npm run build` produces the Vite/PWA client in `dist/`. Vercel serves those files from its CDN.
- `api/index.mjs` boots the existing Fastify application once per function instance and forwards requests. `/api/*` is rewritten to it; other routes fall back to `index.html`.
- `server.mjs` remains the long-running local entrypoint. It binds to `0.0.0.0` so a phone on the same network can reach a development machine.
- The function includes `dist/` and `public/` because the Fastify app can serve the application shell and fall back to it.
- Authenticated responses use `no-store`. Hashed `/assets/*` files are immutable for one year; `sw.js`, `manifest.webmanifest` and `version.json` are revalidated.

## Environment variables

Production values are stored in Vercel, not in Git.

| Variable | Production value | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Neon pooled connection string (secret) | Durable PostgreSQL storage |
| `COOKIE_SECURE` | `true` | Secure HttpOnly session cookie behind HTTPS |
| `BUSINESS_TIMEZONE` | `Asia/Kolkata` | Company business date |
| `DB_MIGRATE` | `false` | Schema is migrated explicitly, not during requests |
| `DB_SEED` | `false` | Never seed demo accounts during requests |
| `LOGIN_RATE_LIMIT` | `15` | Login attempts per minute per IP |

Optional local/API values are documented in [`.env.example`](../.env.example). `PG_POOL_MAX` defaults to `3` per function instance. `APP_ORIGINS` adds extra allowed browser origins for the mobile client; the Expo client sends a Bearer token and does not depend on cookies.

The application does not load `.env` files automatically. Export variables in the shell, use your process manager, or set them in Vercel.

## Deploy

```bash
npm ci
npm run build
npm test
vercel link
vercel env add DATABASE_URL production
vercel --prod
```

`npm run db:setup` applies the schema and seeds a new empty database. Run it explicitly with the production `DATABASE_URL` before the first request:

```bash
DATABASE_URL="postgresql://..." npm run db:setup
```

Do not run `db:setup` against a database that already contains business records unless you intend to apply additive migrations. Seeding only inserts when the corresponding records are absent.

The deployed function uses the pooled Neon endpoint. Direct connections are useful for `db:setup` and administrative queries; serverless functions should use the pooler.

## Production verification

Verified on 27 November 2026 against the live URL:

| Check | Result |
| --- | --- |
| `GET /api/health` | `200 {"status":"ok","database":"ok"}` |
| Login and authenticated dashboard | Passed |
| `/api/today` for both sales accounts | Passed (3 and 5 stops) |
| Static asset caching | `Cache-Control: public, max-age=31536000, immutable` |
| `sw.js`, manifest, version JSON | `no-cache` |
| Automated axe scan | 0 violations on dashboard, customers, mobile visits and customer details |
| Production screenshots | [`docs/media/prod-*.png`](media/README.md#production-gallery) |

Run `node scripts/prod-smoke.mjs` to repeat the smoke test and regenerate the production screenshots. Override `PROD_URL` or `DEMO_PASSWORD` when needed. The script logs expected `401` responses while the app checks for an existing session before login; those are not application errors.

## Expo React Native client

The client lives in `mobile/` and uses Expo SDK 58, React Native 0.88 and TypeScript. It is a separate client, not a WebView.

```bash
cd mobile
npm ci
copy .env.example .env
npm run typecheck
npm run export:android
npm start
```

Set `EXPO_PUBLIC_API_URL` to the deployed URL (`https://journey-plan-management.vercel.app`) or to a LAN address such as `http://192.168.1.10:3001` when testing against a local server. Start the local API with `HOST=0.0.0.0 npm start`; a phone cannot reach `127.0.0.1` on the development machine.

The client stores the Bearer token in Expo SecureStore, keeps a read-only snapshot for offline viewing, and sends visit updates with operation IDs and version checks. It covers login, today's assigned stops, unplanned visits, visit details, status, notes and simple orders. Administrator modules remain web-only.

`npx expo export --platform android` bundles successfully. The Android package is not signed or published to a store. Expo SDK 58 officially supports Node `^22.13`, `^24.3` or `^26`; Node 25 type-checks and bundles but prints an engine warning.

## Operational boundaries

- Vercel free tier: the function may cold-start after idle periods; Neon may suspend an idle database and wake on the next query.
- One function region (`sin1`) serves all users. This is a demonstration deployment, not a multi-region capacity claim.
- Demo accounts and the seeded password are public. Replace them before using real data.
- There is no automated backup/retention policy beyond the Neon project defaults and no conflict-reconciliation service. Conflicted offline work is exported manually.
- `vercel build --prod` currently fails on Windows with `EPERM` symlink errors in the Vercel CLI cache. Remote builds and `vercel --prod` work; the failure is local to that cache.
- Physical-device one-handed use, real network radios and store distribution remain unverified.
