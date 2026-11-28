// PostgreSQL schema. Applied automatically on first connection and by `npm run db:migrate`.
// Every statement is idempotent so it is safe to run repeatedly.
export const SCHEMA_SQL = `
create extension if not exists pgcrypto;

-- Users and sessions --------------------------------------------------------------
create table if not exists users (
  id             uuid primary key default gen_random_uuid(),
  username       text not null,
  display_name   text,
  password_hash  text not null,
  created_at     timestamptz not null default now(),
  last_login_at  timestamptz
);
create unique index if not exists users_username_idx on users (lower(username));

create table if not exists user_sessions (
  token_hash  text primary key,
  user_id     uuid not null references users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists user_sessions_expires_idx on user_sessions (expires_at);

create table if not exists auth_attempts (
  id          bigint generated always as identity primary key,
  login       text,
  ip          text,
  created_at  timestamptz not null default now()
);
create index if not exists auth_attempts_created_idx on auth_attempts (created_at);

-- Leads -----------------------------------------------------------------------------
create table if not exists leads (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 1 and 300),
  category             text,
  phone                text,
  phone_e164           text,                    -- e.g. 233241234567 (digits only)
  whatsapp_eligible    boolean not null default false,
  email                text,
  address              text,
  city                 text,
  area                 text,

  website              text,
  website_status       text not null default 'unknown'
                       check (website_status in ('has_website','no_website_found','needs_review','inaccessible','unknown')),
  website_confidence   text not null default 'low' check (website_confidence in ('low','medium','high')),
  website_verified     boolean not null default false,
  website_checked_at   timestamptz,
  website_http_status  integer,
  website_note         text,

  source               text not null check (source in ('google','jiji','manual','csv')),
  google_place_id      text,
  google_maps_url      text,
  google_fetched_at    timestamptz,             -- Google content older than 30 days is purged
  rating               numeric(2,1),
  rating_count         integer,
  jiji_url             text,
  jiji_listing_title   text,
  source_note          text,

  is_sample            boolean not null default false,
  saved                boolean not null default false,
  crm_status           text not null default 'new'
                       check (crm_status in ('new','contacted','awaiting_response','replied','interested',
                                             'meeting_scheduled','proposal_sent','client_acquired','not_interested')),
  priority_score       integer check (priority_score between 0 and 100),
  ai_summary           text,
  ai_signals           jsonb,
  ai_source            text,                    -- 'gemini' or 'rules'
  ai_updated_at        timestamptz,
  notes                text,
  next_follow_up       date,
  last_contacted_at    timestamptz,
  discovered_at        timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index if not exists leads_place_idx on leads (google_place_id) where google_place_id is not null;
create unique index if not exists leads_jiji_idx on leads (jiji_url) where jiji_url is not null;
create index if not exists leads_phone_idx on leads (phone_e164) where phone_e164 is not null;
create index if not exists leads_status_idx on leads (crm_status);
create index if not exists leads_discovered_idx on leads (discovered_at desc);
create index if not exists leads_name_city_idx on leads (lower(name), lower(coalesce(city, '')));

create table if not exists lead_activity (
  id          bigint generated always as identity primary key,
  lead_id     uuid not null references leads (id) on delete cascade,
  type        text not null check (type in ('created','status','note','whatsapp','follow_up','website_check','ai','edit','merge')),
  body        text,
  meta        jsonb,
  user_id     uuid references users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists lead_activity_lead_idx on lead_activity (lead_id, created_at desc);

-- Outreach templates --------------------------------------------------------------------
create table if not exists outreach_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  body        text not null check (char_length(body) between 1 and 2000),
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Search history and API usage ---------------------------------------------------------
create table if not exists search_history (
  id            bigint generated always as identity primary key,
  source        text not null,
  query         text not null,
  result_count  integer not null default 0,
  demo          boolean not null default false,
  user_id       uuid references users (id) on delete set null,
  created_at    timestamptz not null default now()
);

create table if not exists api_usage (
  day      date not null,
  service  text not null,
  count    integer not null default 0,
  primary key (day, service)
);
`

export const DEFAULT_TEMPLATE = {
  name: 'Introduction',
  body:
    'Hello! I came across {business_name} and wanted to introduce Baiden Creatives. ' +
    'We help businesses establish a professional online presence through modern websites. ' +
    'I would love to show you how a website could help customers discover your business and contact you more easily. ' +
    'Would you be open to a quick conversation?',
}
