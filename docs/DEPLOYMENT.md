# Deployment runbook

## 1. Build and validate

Use Node.js 22 and install the locked dependencies:

```bash
npm ci
npm run check:migrations
npm run typecheck
npm test
npm run build
```

The Pages build command is `npm run build` and the build output directory is `dist`. The repository intentionally does not set `pages_build_output_dir` in `wrangler.toml`; keep the Pages project output setting in the Cloudflare dashboard so it does not overwrite dashboard configuration.

## 2. Create Cloudflare resources

1. Create a Cloudflare Pages project from this repository.
2. Create a D1 database and an R2 bucket.
3. In **Pages → Settings → Functions → Bindings**, add:
   - D1 binding named `DB`
   - R2 bucket binding named `STORAGE`
4. Keep the R2 bucket private. Public listing images are served through the allowlisted `/media/*` route; private proofs and messages are served only after authorization.
5. Set the Pages build command to `npm run build` and output directory to `dist`.

The `ASSETS` binding is supplied by Cloudflare Pages and is used for the HTML shell and static assets.

## 3. Configure environment values

Add these as Pages environment variables or encrypted secrets as appropriate:

| Setting | Required value |
| --- | --- |
| `APP_ENVIRONMENT` | `production` |
| `SESSION_SECRET` | A cryptographically random value of at least 32 characters |
| `ADMIN_SETUP_TOKEN` | A one-time random value of at least 16 characters |
| `BREVO_API_KEY` | A Brevo API key with transactional email permission |

Do not commit these values. Rotate `SESSION_SECRET` carefully because changing it invalidates existing session/CSRF hashes. Remove or rotate `ADMIN_SETUP_TOKEN` after the first administrator is created.

In Brevo, verify the sender domain/address and configure the sender in Nearbuy platform settings. The admin **Email & security** screen can check configuration and send a test message after email delivery is configured.

## 4. Apply migrations

Apply migrations in filename order before deploying code that depends on new columns. For a remote D1 database, use Wrangler with the database configured for the `DB` binding:

```bash
npx wrangler d1 migrations apply DB --remote
```

If the database is not resolvable from the local Wrangler configuration, use the Cloudflare dashboard's D1 migration/SQL workflow or provide the database ID through your local, uncommitted Wrangler configuration. Do not put database credentials in the repository.

Take a backup before applying schema changes to an existing database. The included checker validates a fresh local database:

```bash
npm run check:migrations
```

## 5. Bootstrap the first administrator

1. Open `/setup` on the deployed site.
2. Enter the one-time `ADMIN_SETUP_TOKEN` and the administrator account details.
3. Sign in and open the admin console.
4. Confirm `/api/setup-status` reports no pending migrations or missing required configuration.
5. Remove/rotate the setup token and assign narrower roles to other administrators where possible.

The setup endpoint only works while no super administrator exists. An existing administrator must assign subsequent roles.

## 6. Production smoke checks

Verify each item in a real deployed environment:

- Public home, browse, category, seller, and information pages render.
- Registration email arrives, the OTP can be consumed once, and login creates a secure session.
- A seller can upload a permitted image, publish an advertisement, and see it in public results.
- A buyer can save an advertisement and receive an opt-in price/status notification.
- Two accounts can exchange private messages; an unrelated account cannot read the conversation or attachment.
- A purchase request requires both terms acceptances, valid delivery progress, and two completion confirmations before review.
- Private payment/delivery proofs are unavailable through `/media/*` and to unrelated users.
- A report reviewer can access only a related open-report conversation/asset, and the read appears in the audit log.
- Limited administrator roles receive only their permitted screens and APIs.
- D1 migrations, R2 reads/writes, Brevo delivery, robots.txt, and sitemap.xml all work in production.

## Updating the application

1. Run the local checks and review the migration diff.
2. Back up D1 and apply required migrations in order.
3. Deploy the new Pages build and Functions.
4. Repeat the production smoke checks, especially private media and role boundaries.

## Known limits

This repository does not include a payment processor, courier API, or production deployment verification. The bundled location data has no upazila-level rows. Real D1/R2/Brevo credentials and a live Cloudflare project are required before calling the marketplace production-ready.
