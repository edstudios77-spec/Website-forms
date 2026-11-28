# Baiden Creatives — Client Project Brief

A client onboarding and website project intake platform for Baiden Creatives
(baidencreatives.org). It has three parts. Clients open a link, work through a
10-step brief and get a project reference number. The team manages every brief
from a private admin dashboard.

**Stack:** React 19 + TypeScript + Vite + Tailwind CSS v4, with Supabase for the
Postgres database, Auth and Storage. It is a static single-page app that deploys to Vercel, Netlify or any static host.

## Routes

| Path | Who | What |
| --- | --- | --- |
| `/` | Public | Landing page |
| `/brief` | Public | Multi-step questionnaire (autosaves, resumable) |
| `/success/:ref` | Public | Confirmation with project reference (only after the server confirms) |
| `/admin/login` | Team | Sign in |
| `/admin` | Admins | All briefs: search, filters, stats, CSV export |
| `/admin/briefs/:id` | Admins | Full brief, files (preview/download), status, notes, history, CSV/JSON/print export |

Send clients the link to `/brief`, or to `/` if you want them to see the intro first.

## Setup

### 1. Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run all of
   `supabase/migrations/20261127000000_init.sql`. The script is safe to re-run.
   If you use the Supabase CLI, run `supabase db push` instead.
   The migration creates:
   - the tables `clients`, `submissions`, `submission_assets`, `internal_notes`, `status_history` and `admins`
   - Row Level Security on every table
   - the private storage bucket `project-assets` (15 MB per file, with an allow-list of image, PDF and document types)
   - the `submit_project_brief` function, which is the only way the public can write data

### 2. Create an admin

1. In **Authentication → Users**, select **Add user** and create the team member's email and password.
2. In **SQL Editor**, run:

   ```sql
   insert into public.admins (user_id, full_name)
   select id, 'Your Name' from auth.users where email = 'you@baidencreatives.org';
   ```

3. In **Authentication → Providers → Email**, turn off **Allow new users to sign up**. Only accounts you create can sign in, and only accounts in `admins` can see data.
4. In **Authentication → URL Configuration**, set the Site URL to your deployed domain, for example `https://brief.baidencreatives.org`. Add `https://<domain>/admin/reset-password` to the redirect URLs so password resets work.

### 3. Run locally

```bash
cp .env.example .env.local   # fill in Project URL + anon public key (Settings → API)
npm install
npm run dev
```

### 4. Deploy (Vercel)

Import the repo and add the env vars `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
`vercel.json` already handles SPA routing and security headers.

## Security model

- The **anon key is public by design**. Every protection lives in the database.
- Anonymous visitors **cannot read any table**. They can only call
  `submit_project_brief`. That function validates the payload (required fields,
  email and phone CHECK constraints, a size cap, the confirmation flag) and writes
  the client, submission and file records in one transaction.
- **Submissions are idempotent.** Each draft has a UUID, so a retried or
  double-clicked submit returns the same reference and never creates a duplicate.
- **Uploads:** visitors can upload only into `uploads/<draft-uuid>/`. They cannot
  list, read, overwrite or delete files. On submit, the database checks that each
  file actually exists in that draft's folder.
- **Admins** are users listed in `public.admins`, checked by `is_admin()`. Admins
  can read everything and change a brief's status. Column-level grants plus a
  trigger stop anyone from editing a client's answers. Admins can add notes and
  delete only their own. Files are opened through signed URLs that expire after 5 minutes.
- Every status change is written to `status_history` automatically.

## Customising

All questions, options, conditional logic and validation live in
**`src/form/schema.ts`**. The form, the review step and the admin view are all
generated from it. Budget ranges are currently in GH₵; edit the `budget` options to change them.
Colours and type tokens are in `src/index.css`.

## Notes and limitations

- Draft progress is saved in the browser (`localStorage`), so it resumes on the same device only.
- Files upload to storage as soon as they are added. Files from drafts that are
  never submitted stay in `uploads/`. You can clean them up periodically by
  deleting objects that have no matching `submission_assets` row.
- There are no email notifications yet. You could add them with a Supabase Database Webhook on
  `submissions` insert that calls an email service such as Resend.
