# GAHub — General Affair Workspace

GAHub is a personal-first operations workspace for General Affairs teams. It brings legal-document tracking, renewal reminders, task follow-up, office-letter generation, private attachments, and workspace backup into one React application.

**[Live deployment](https://gahub.pages.dev)** · **[Repository](https://github.com/rhakiem2003/GAHub)** · **[Interactive mockups](mockups/)**

> The live application uses owner-only authentication; public registration is disabled. Mockups use fictional sample data and are not connected to the production database.

## Product scope

### Implemented in the application

- Owner-only email/password authentication, password recovery, and magic-link sign-in.
- Personal workspace with Asia/Jakarta date handling.
- Dashboard with clickable summary cards and deep links into filtered views.
- Legalitas & STNK records with categories, attachments, expiry states, archive, and renewal history.
- Reminder reconciliation at H-30, H-15, H-7, H-3, H-1, and H-0.
- Optional browser Web Push with notification-click deep links.
- Tasks and follow-up with priority, due date, status, notes, and document links.
- Global search across legal records, tasks, and generated-document history.
- Current SIK office-letter DOCX generator with private storage, preview, print, and history.
- Full JSON backup v2 and owner-only transactional restore.
- Legal-record and task CSV exports.
- Row Level Security, private Storage bucket, activity logs, and hardened DOCX preview.
- PWA navigation caching, offline fallback, and controlled service-worker updates.

### Interactive mockups and planned modules

The following experiences are available as standalone HTML mockups. They demonstrate product direction and interaction patterns but are **not production modules yet**:

- Grouped document import with per-family templates and renewal-on-import.
- Multi-location inventory ledger and stock movements.
- Per-unit asset register with assignment, warranty, and service history.
- Maintenance schedules, work orders, and service records.
- Vendor directory, contracts, expiry alerts, and evaluations.
- Universal Indonesian office-letter generator with built-in templates and optional DOCX overrides.

## Preview

| Document import | Multi-location inventory |
| --- | --- |
| [![Document import mockup](docs/images/mockup-document-import.png)](mockups/document-import.html) | [![Multi-location inventory mockup](docs/images/mockup-inventory.png)](mockups/inventory-multi-location.html) |

| Asset register | Maintenance and vendors |
| --- | --- |
| [![Asset register mockup](docs/images/mockup-assets.png)](mockups/inventory-assets.html) | [![Maintenance and vendor mockup](docs/images/mockup-maintenance-vendor.png)](mockups/maintenance-vendor-management.html) |

To browse mockups locally:

```bash
node mockups/.serve.mjs
```

Then open `http://127.0.0.1:4321`.

## Tech stack

- React 19 and TypeScript 7
- Vite 8
- Astryx Core and Neutral theme 0.7.17
- StyleX
- Supabase JS 2.119.2 and Supabase CLI 3.4.0
- Docxtemplater, PizZip, docx-preview, and docx
- Vitest 5
- Wrangler 4.169.0 for Cloudflare Pages

## Architecture

```text
src/
  app/          Auth, workspace providers, reminders, and navigation
  domain/       Models, date rules, and pure filter logic
  features/     Dashboard, auth, legal, tasks, documents, and settings
  shared/       Reusable UI, backup, push, DOCX, and file utilities
  infrastructure/supabase/
                Browser client configuration

supabase/
  migrations/   Schema, RLS, Storage, restore, push, and scheduling
  functions/    send-reminders Edge Function
  tests/        pgTAP security and workspace-integrity assertions

mockups/        Standalone interactive product mockups
public/         PWA assets, service worker, manifest, and security headers
```

The frontend never receives a Supabase service-role key. Server-only reminder credentials stay in Supabase Vault and Edge Function secrets.

## Local development

Requirements:

- Node.js 22+
- npm
- Docker Desktop or a compatible container runtime for local Supabase
- A Supabase project only when running against hosted services

```powershell
npm ci
Copy-Item .env.example .env.local
npm run supabase:start
npm run supabase:reset
npm run supabase:test
npm run dev
```

Use the local API URL and anon/publishable key printed by the Supabase CLI:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=
VITE_VAPID_PUBLIC_KEY=
```

Never put a service-role key, VAPID private key, or other server secret in a `VITE_` variable. Local environment files, build output, Cloudflare state, Supabase temporary files, backups, and exports are excluded from Git.

After the local migrations succeed, create the first owner through local Supabase Studio/Auth administration at `http://127.0.0.1:54323`. Public sign-ups remain disabled.

## Database and security model

The migration sequence defines:

1. Core workspace schema, RLS, triggers, and private Storage bucket.
2. Backup v2 restore and owner backfill.
3. Web Push subscriptions and reminder queue functions.
4. File/workspace integrity and notification operator policies.
5. Data API grants, scheduler functions, and endpoint validation.
6. Restrictions on internal function execution.

RLS is the row-level authorization boundary. Backup restore is limited to an owner with exactly one active workspace and replaces operational data transactionally. Full backups contain private file contents and must be treated as sensitive.

## Browser reminders

In-app reminders are reconciled when the app opens, when the tab becomes visible, and hourly while active. Background delivery additionally requires:

- A VAPID key pair, with only the public key in `VITE_VAPID_PUBLIC_KEY`.
- A deployed `send-reminders` Edge Function.
- Server-only Supabase and VAPID secrets.
- Supabase Vault values for the project URL and reminder service-role key.
- `pg_cron` and `pg_net`, followed by explicit scheduler activation.

Notification permission is requested only when the user enables browser notifications.

## Verification

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

Database tests require a running local Supabase stack:

```bash
npm run supabase:reset
npm run supabase:test
```

Vitest covers date boundaries, expiry filters, reminder offsets, deep-link parsing, backup validation, push helpers, DOCX preview hardening, and document deletion. pgTAP covers RLS, Data API grants, function privileges, scheduler restrictions, and push endpoint constraints.

## Deployment

`wrangler.toml` targets the Vite build output in `dist`. Configure the public Supabase URL and anon/publishable key, plus the optional VAPID public key, in Cloudflare Pages.

```bash
npm run deploy:pages
```

Hosted migrations, Auth configuration, Vault secrets, cron activation, and Cloudflare authorization remain owner-operated steps.

## Current limitations

- Offline writes are not implemented.
- Web Push requires hosted configuration and HTTPS.
- Inventory, asset, maintenance, vendor, import, and universal-generator experiences shown in `mockups/` are not yet integrated into the production app.
- Local database and end-to-end hosted checks require the appropriate local or owner-authorized environment.

## Documentation

- [Document import design](docs/superpowers/specs/2026-11-28-document-import-design.md)
- [Document import implementation plan](docs/superpowers/plans/2026-11-29-document-import.md)
- [Inventory multi-location plan](docs/superpowers/plans/2026-11-28-inventory-multi-location.md)
- [Universal office-letter generator design](docs/superpowers/specs/2026-11-29-universal-office-letter-generator-design.md)
- [Auth recovery and magic-link design](docs/superpowers/specs/2026-11-29-auth-recovery-magic-link-design.md)

## Portfolio notes

This repository is prepared as a public portfolio project. It contains source code, database migrations, tests, design documents, and fictional mockup data. It does not contain local environment files, credentials, private workspace exports, production backups, or Cloudflare/Supabase local state.
