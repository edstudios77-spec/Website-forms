# Trustworthy: Client Project Brief

The client onboarding and project intake platform for Trustworthy, website design and development by Michael, Daniel & David.
Clients fill in a 10-step project brief and receive a project reference number.
Staff manage the submitted briefs from a private admin dashboard.

**Stack:** React, TypeScript, Vite and Tailwind CSS on the front end. Node.js API routes in `/api` run as Vercel serverless functions. Data is stored in **PostgreSQL**.

## Routes

| Path | Who | What |
| --- | --- | --- |
| `/` | Public | Landing page |
| `/brief` | Public | Multi-step questionnaire (autosaves, resumable) |
| `/success/:ref` | Public | Confirmation with project reference |
| `/admin/login` | Staff | Sign in |
| `/admin` | Staff | All briefs: search, filters, CSV export |
| `/admin/briefs/:id` | Staff | Full brief, files, status, notes, history, CSV/JSON/print export |

## Setup

### 1. Create a PostgreSQL database

Any PostgreSQL 13+ server works, including Neon, Vercel Postgres (Neon), Railway, Render, Supabase Postgres or your own server.
Copy its connection string.

### 2. Create the tables and the first admin

```bash
cp .env.example .env.local        # set DATABASE_URL
npm install
npm run db:migrate                 # creates the tables (safe to re-run)
npm run admin:create -- you@example.com "Your Name"
```

`admin:create` asks for a password of at least 10 characters. Run it again for the same email to reset that admin's password. Resetting a password also signs that admin out everywhere.

### 3. Run locally

```bash
npm run dev
```

The Vite dev server runs the `/api` routes as well, so the whole app works locally.

### 4. Deploy to Vercel

In the Vercel project, go to **Settings → Environment Variables** and add `DATABASE_URL`. Then redeploy.
If your database uses a self-signed certificate, also set `DATABASE_SSL=no-verify`. If it has no SSL, set `DATABASE_SSL=disable`.

## Database

The schema is in `db/schema.sql`:

| Table | Holds |
| --- | --- |
| `clients` | Contact details for each submission |
| `submissions` | Each project brief: reference, status, key fields and the full answers as JSON |
| `uploads` | Uploaded files, stored in the database as `bytea` |
| `internal_notes` | Staff notes on a brief |
| `status_history` | Every status change: who made it and when |
| `admins`, `admin_sessions`, `login_attempts` | Staff accounts and sign-in |

## Security

- Clients can only call two endpoints: `POST /api/upload` and `POST /api/submit`.
  The server re-runs the same validation as the form. It writes the client,
  submission and file links in a single transaction.
- Submitting is idempotent. Each draft has a UUID, so a retried submit returns
  the original reference and never creates a duplicate.
- Uploads are restricted to images, PDFs and office documents, up to 4 MB per
  file and 30 files per brief, with a per-IP hourly limit. The file type comes from
  the extension, not from the browser. Files are only served to signed-in staff.
  Only images and PDFs display in the browser; everything else downloads.
- Staff passwords are hashed with scrypt. Sessions use random tokens, and only a
  hash of each token is stored. Session cookies are HttpOnly, Secure and SameSite=Strict.
  Every admin write also requires a CSRF header. Sign-in is limited to 8 failed
  attempts per email or IP address every 15 minutes.
- All SQL is parameterised.

## Customising

All questions, options, conditional logic and validation live in
`src/form/schema.ts`. That one file drives the form, the review step, server
validation and the admin view. Budget ranges are in GH₵. Colours and fonts are in `src/index.css`.

## Notes

- Draft progress is saved in the browser, so a client can resume on the same device only.
- Files from briefs that are never submitted stay in `uploads` with no
  `submission_id`. To clean them up periodically:
  `delete from uploads where submission_id is null and created_at < now() - interval '30 days';`
- Larger files such as videos can be shared as links in the form.
