# Nearbuy

Nearbuy is an electronics classified-advertisement marketplace for buyers and sellers in Bangladesh. Buyers can discover listings, save favorites, message sellers privately, and manage a purchase request through agreed terms, delivery, completion, and a verified review.

Nearbuy is a coordination layer, **not a payment processor or delivery custodian**. It does not hold funds, verify bank transfers, or guarantee that an item will be delivered.

## Stack.

- React 19, React Router, TypeScript, Vite, and Tailwind CSS
- Hono running as a Cloudflare Pages Function
- Cloudflare D1 for relational data and R2 for uploaded media
- Brevo for transactional email
- Argon2id password hashing and hashed, expiring session tokens

## Local development

Use Node.js 22 (the migration checker uses `node:sqlite`). The tested environment is Node 22.22 and npm 10.9.

```bash
npm ci
cp .dev.vars.example .dev.vars
# Edit .dev.vars with local secrets; it is gitignored.
npm run db:migrate:local
npm run dev
```

`npm run dev` builds the client and starts Wrangler Pages on `0.0.0.0:8788`. Open the local preview URL. For a Vite-only frontend, run `npm run dev:web` in another terminal; its `/api` and `/media` proxies target the Wrangler server.

For local email delivery, configure a Brevo API key and a verified sender in platform settings. Tests stub Brevo, so they do not need real email credentials.

## Checks

```bash
npm run check:migrations
npm run typecheck
npm test
npm run build
```

The tests exercise the real Hono application against local D1 and R2 with a stubbed Brevo provider. They cover authentication, CSRF, password recovery, listing privacy, search, messaging authorization, deals, delivery, reviews, analytics deduplication, saved-follower notifications, private media, report-scoped moderation, and limited administrator roles. `.github/workflows/ci.yml` runs the migration, typecheck, test, and build checks without deploying anything.

## Configuration

Copy `.dev.vars.example` for local development. Do not commit `.dev.vars` or production secrets.

| Name | Purpose |
| --- | --- |
| `DB` | D1 database binding |
| `STORAGE` | R2 bucket binding |
| `SESSION_SECRET` | Random secret of at least 32 characters for sessions, OTPs, CSRF, and IP hashing |
| `ADMIN_SETUP_TOKEN` | One-time bootstrap token of at least 16 characters |
| `BREVO_API_KEY` | Brevo transactional email API key |
| `APP_ENVIRONMENT` | Use `development` locally; use `production` in Cloudflare Pages |

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Cloudflare setup and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the request, data, and authorization model.

## Marketplace workflow

1. A seller creates a draft or publishes an advertisement with owned photographs and valid location/category details.
2. A buyer saves an advertisement or starts a private conversation.
3. A purchase request is accepted by the seller, then both parties accept the current payment and delivery terms.
4. The seller confirms the deal. Nearbuy reserves the advertisement but does not reserve funds.
5. Delivery details and private proofs are shared only with the participants. Courier/local delivery moves through scheduled, in-transit, and delivered states; pickup is marked delivered at handover.
6. After delivery is marked delivered, both parties confirm completion. The buyer can then leave one verified review.

Editing agreed terms resets both parties' acceptance. Completion is rejected until delivery is actually marked delivered.

## Privacy and administration

Public listing and seller responses omit private contact fields unless the seller explicitly enabled sharing. Messages, deal details, delivery destinations, and payment/delivery proofs are private. Participants can access their own resources. Administrators do not inherit participant access merely from being an administrator; report reviewers use an open-report-scoped, audited conversation/file endpoint.

Public R2 folders are limited to `advertisement`, `profile`, and `site`. Message, payment-proof, and delivery-proof objects stay in private folders and require authorization.

The bundled location dataset contains 633 rows: 8 divisions, 64 districts, and 561 area rows. It does not currently contain upazila-level rows.

## Current verification status

Local typechecking, migration validation, tests, and the production build pass. Real D1/R2/Brevo credentials, a deployed Cloudflare instance, and production email delivery have not been verified in this workspace. Payment processing and delivery guarantees remain intentionally unimplemented.
