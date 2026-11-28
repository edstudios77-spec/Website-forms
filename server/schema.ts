// Database schema. Applied automatically on first connection (see server/db.ts)
// and by `npm run db:migrate`. Every statement is idempotent.
export const SCHEMA_SQL = `
-- Trustworthy: client project brief platform
-- PostgreSQL schema. Safe to run more than once (npm run db:migrate).

create extension if not exists pgcrypto;

do $$ begin
  create type project_status as enum (
    'new_submission',
    'under_review',
    'awaiting_client_response',
    'quotation_sent',
    'approved',
    'in_development',
    'completed',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

-- Administrators -------------------------------------------------------------
create table if not exists admins (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique check (email = lower(email)),
  full_name      text,
  password_hash  text not null,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  last_login_at  timestamptz
);

-- Sign in with email or username (added later; safe to re-run).
alter table admins add column if not exists username text;
alter table admins alter column email drop not null;
create unique index if not exists admins_username_idx on admins (lower(username));
do $$ begin
  alter table admins add constraint admins_login_check check (email is not null or username is not null);
exception when duplicate_object then null; end $$;

create table if not exists admin_sessions (
  token_hash  text primary key,             -- sha256 of the cookie token
  admin_id    uuid not null references admins (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  user_agent  text
);
create index if not exists admin_sessions_admin_idx on admin_sessions (admin_id);
create index if not exists admin_sessions_expires_idx on admin_sessions (expires_at);

create table if not exists login_attempts (
  id          bigint generated always as identity primary key,
  email       text,
  ip          text,
  created_at  timestamptz not null default now()
);
create index if not exists login_attempts_recent_idx on login_attempts (created_at);

-- Clients ---------------------------------------------------------------------
create table if not exists clients (
  id            uuid primary key default gen_random_uuid(),
  full_name     text not null check (char_length(full_name) between 2 and 160),
  company_name  text not null check (char_length(company_name) between 1 and 200),
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone         text not null check (char_length(phone) between 5 and 40),
  whatsapp      text check (char_length(whatsapp) <= 40),
  country       text not null check (char_length(country) between 2 and 100),
  city          text check (char_length(city) <= 120),
  industry      text not null check (char_length(industry) between 2 and 120),
  created_at    timestamptz not null default now()
);
create index if not exists clients_email_idx on clients (lower(email));

-- Project briefs ----------------------------------------------------------------
create table if not exists submissions (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique,
  draft_id        uuid not null unique,      -- idempotency key from the browser
  client_id       uuid not null references clients (id) on delete restrict,
  project_name    text not null,
  categories      text[] not null default '{}',
  pages           text[] not null default '{}',
  features        text[] not null default '{}',
  budget          text,
  urgency         text,
  preferred_date  date,
  launch_date     date,
  answers         jsonb not null,
  status          project_status not null default 'new_submission',
  user_agent      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists submissions_created_idx on submissions (created_at desc);
create index if not exists submissions_status_idx on submissions (status);
create index if not exists submissions_categories_idx on submissions using gin (categories);

-- Uploaded files (stored in the database) ---------------------------------------
create table if not exists uploads (
  id             uuid primary key default gen_random_uuid(),
  draft_id       uuid not null,
  submission_id  uuid references submissions (id) on delete cascade,
  file_name      text not null,
  mime_type      text not null,
  size_bytes     integer not null check (size_bytes > 0),
  kind           text not null check (kind in ('inspiration', 'brand_asset')),
  data           bytea not null,
  ip             text,
  created_at     timestamptz not null default now()
);
create index if not exists uploads_draft_idx on uploads (draft_id);
create index if not exists uploads_submission_idx on uploads (submission_id);
create index if not exists uploads_orphan_idx on uploads (created_at) where submission_id is null;

-- Internal notes -----------------------------------------------------------------
create table if not exists internal_notes (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references submissions (id) on delete cascade,
  author_id      uuid references admins (id) on delete set null,
  body           text not null check (char_length(body) between 1 and 10000),
  created_at     timestamptz not null default now()
);
create index if not exists internal_notes_submission_idx on internal_notes (submission_id, created_at desc);

-- Status history -------------------------------------------------------------------
create table if not exists status_history (
  id             bigint generated always as identity primary key,
  submission_id  uuid not null references submissions (id) on delete cascade,
  from_status    project_status,
  to_status      project_status not null,
  changed_by     uuid references admins (id) on delete set null,
  changed_at     timestamptz not null default now()
);
create index if not exists status_history_submission_idx on status_history (submission_id, changed_at desc);
`
