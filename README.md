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
| `/admin` | Staff | All briefs: list or full answers, search, filters, downloads |
| `/admin/briefs/:id` | Staff | Full brief, files, status, notes, history, CSV/JSON/print export |

## Setup

1. **Connect a PostgreSQL database.** In Vercel, go to the project, then **Storage**, then **Create Database**. Choose **Neon** (free) and connect it to this project. That sets `DATABASE_URL` automatically. Any other PostgreSQL 13+ database also works: add its connection string as `DATABASE_URL` in **Settings → Environment Variables**.
2. **Redeploy** (Deployments → ⋯ → Redeploy). The app creates its tables automatically on first use.
3. **Create the first staff account.** Open `/admin` on the site. While no staff account exists, it shows a setup form that asks for the setup code (the `SETUP_CODE` environment variable). After the first account exists, the setup form is permanently disabled.

Add or reset staff accounts from a computer with the repository:

```bash
npm install
```

```bash
DATABASE_URL=postgres://... npm run admin:create -- name@example.com "Full Name"
```

### Run locally

```bash
cp .env.example .env.local   # set DATABASE_URL (and optionally SETUP_CODE)
npm install
npm run dev
```

The Vite dev server serves the `/api` routes as well.

### Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (`POSTGRES_URL` also works) |
| `SETUP_CODE` | For first setup | Code for creating the first staff account at `/admin` (12+ characters) |
| `DATABASE_SSL` | No | `disable` for servers without SSL, `no-verify` for self-signed certificates |

## Downloads

On the admin dashboard (they follow the current filters):

- **Answers spreadsheet**: one CSV with one row per brief and one column per question. It opens in Excel or Google Sheets.
- **Download everything**: one ZIP containing `All answers.csv`, plus a folder per brief with a readable `Answers.txt` and every file the client uploaded.

## Database

The schema is in `server/schema.ts`. It is applied automatically on first connection and by `npm run db:migrate`.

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
