# Architecture

## Request flow

Cloudflare Pages serves the built React application from `dist`. `public/_routes.json` excludes static assets from the Pages Function. Dynamic requests enter `functions/[[path]].ts`, which calls the Hono application in `server/app.ts`.

- `/api/*` is the JSON API, with request preparation, CSRF checks, rate limits, and consistent error responses.
- `/media/*` serves allowlisted public R2 objects.
- `/robots.txt` and `/sitemap.xml` are generated from current public content.
- Other page requests pass through `server/seo.ts` for metadata, structured data, and server-rendered public content before the React router hydrates.

The React application uses relative API URLs. It does not need a separate browser-facing backend origin.

## Modules

| Path | Responsibility |
| --- | --- |
| `src/` | React pages, console, admin screens, routing, session state, and styles |
| `server/app.ts` | Hono composition and middleware |
| `server/routes/` | Authentication, account, advertisements, marketplace, messaging, deals, and administration APIs |
| `server/services/` | Advertisement queries/serialization and OTP persistence |
| `server/lib/` | Database, sessions, media, email, validation, rate limits, settings, and audit helpers |
| `shared/` | Domain constants, settings defaults, and Bangladesh location data |
| `migrations/` | Ordered D1 schema and reference-data migrations |
| `tests/` | Real-application integration tests and local D1/R2 harness |

## Data model

The six migrations create 29 tables. Important groups are:

- `users`, `user_sessions`, `email_otps`, and `security_events` for identity and account security.
- `advertisements`, `advertisement_images`, `advertisement_targets`, `categories`, `locations`, and `favorites` for marketplace content and discovery.
- `conversations`, `messages`, and `blocks` for private communication.
- `deals`, `deal_events`, and `reviews` for the purchase workflow and verified feedback.
- `media_assets` for ownership, purpose, bucket, and object-key metadata.
- `reports`, `moderation_actions`, `admin_members`, `admin_roles`, and `admin_audit_logs` for moderation and access control.
- `advertisement_views` and `advertisement_daily_stats` for deduplicated analytics.
- `platform_settings`, `rate_limits`, and `email_log` for configuration and operational controls.

All API values are bound as prepared-statement parameters. JSON fields are validated before storage. Migration `0006` adds per-party terms-acceptance timestamps to existing deal rows.

## Authentication and sessions

Registration and password recovery use six-digit OTPs delivered through Brevo. Passwords are hashed with Argon2id. Session cookies contain random tokens; only keyed hashes are stored in D1. Sessions expire, can be revoked individually or together, and are invalidated on password reset/change.

Authenticated mutations require a CSRF token. Cookie name, `Secure`, `SameSite`, and partitioned-cookie behavior are selected from the request environment. Public responses do not include password hashes, OTPs, session tokens, or private contact fields.

## Authorization model

Administrator permissions are explicit strings such as `overview.view`, `users.manage`, `ads.manage`, `reports.manage`, `categories.manage`, `settings.manage`, `roles.manage`, `email.manage`, and `security.view`.

- A general `isAdmin` flag is used only as a high-level session/UI indicator. It does not grant private deal, message, or media access.
- Listing moderation requires `ads.manage`.
- Participant-only deal actions require the buyer or seller role on that deal.
- Private files require ownership or participation in the relevant conversation/deal.
- Report reviewers with `reports.manage` can use an open-report-scoped endpoint only when the conversation or asset belongs to that report's advertisement. Those reads create audit events.
- Role assignment and each administrative API check their own permission; navigation and route guards mirror those checks.

## Deals and delivery

The deal lifecycle is:

```text
requested → accepted → agreed → confirmed → delivery_scheduled → completed
   │           │         │           │                    │
   └───────────┴─────────┴───────────┴────────────────────┴→ cancelled
```

Terms are stored in minor currency units. Both parties must accept the current terms before seller confirmation. Editing terms clears both acceptance timestamps.

Delivery details are private. Courier and local delivery require `scheduled → in_transit → delivered`; pickup requires `scheduled → delivered` at handover. Completion requires `delivery_scheduled` plus `delivered`, and both participant confirmations. Only then does the advertisement become sold and the buyer review unlock.

Payment status and references are manual records. Nearbuy does not integrate a payment processor, hold funds, or attest to a transfer. Delivery status is a participant record, not a courier tracking integration or a delivery guarantee.

## Media and analytics

Only `advertisement`, `profile`, and `site` keys are eligible for public `/media/*` responses. Keys are checked for safe path segments. Private folders are never publicly served. Private responses use no-store headers, `nosniff`, and a restrictive sandbox CSP.

A view is deduplicated per advertisement, keyed viewer hash, and UTC day. The daily statistics table stores views, unique reach, contact clicks, message inquiries, and favorites. This is privacy-conscious rate limiting/analytics, not a persistent cross-site identity graph.

## Location data

`shared/locations.json` and the location migration contain 8 division, 64 district, and 561 area rows. There are no upazila-level rows in the bundled dataset. The schema can represent upazila values, but the current UI/data should not be described as complete upazila coverage.

## Verification boundary

The integration harness runs the real application with local D1/R2 and a Brevo stub. It does not prove production connectivity, DNS, TLS, email deliverability, or a live deployed marketplace. Those checks belong to the deployment runbook and a real Cloudflare environment.
