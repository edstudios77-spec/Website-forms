-- ============================================================================
-- Baiden Creatives — Client onboarding & project brief platform
-- Initial schema: clients, submissions, assets, notes, status history, admins.
--
-- Security model
--   * The public (anon) role can NOT read or write any table directly.
--   * Clients submit through the `submit_project_brief` RPC (SECURITY DEFINER),
--     which validates input and writes atomically.
--   * Clients may upload files into the private `project-assets` bucket, but
--     only under `uploads/<draft uuid>/...`, and can never list or read files.
--   * Only users listed in `public.admins` can read submissions, files and
--     notes, change status, or write notes.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.project_status as enum (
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

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  full_name  text,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create table if not exists public.clients (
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

create index if not exists clients_email_idx on public.clients (lower(email));

-- ---------------------------------------------------------------------------
-- Submissions (one per project brief)
-- ---------------------------------------------------------------------------
create table if not exists public.submissions (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique,
  draft_id        uuid not null unique,          -- idempotency key from the client
  client_id       uuid not null references public.clients (id) on delete restrict,
  project_name    text not null,
  categories      text[] not null default '{}',
  pages           text[] not null default '{}',
  features        text[] not null default '{}',
  budget          text,
  urgency         text,
  preferred_date  date,
  launch_date     date,
  answers         jsonb not null,                -- full questionnaire answers
  status          public.project_status not null default 'new_submission',
  user_agent      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists submissions_created_idx on public.submissions (created_at desc);
create index if not exists submissions_status_idx on public.submissions (status);
create index if not exists submissions_categories_idx on public.submissions using gin (categories);
create index if not exists submissions_project_name_idx on public.submissions (lower(project_name));

-- ---------------------------------------------------------------------------
-- Uploaded assets (metadata — the bytes live in Storage)
-- ---------------------------------------------------------------------------
create table if not exists public.submission_assets (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.submissions (id) on delete cascade,
  storage_path   text not null unique,
  file_name      text not null,
  mime_type      text,
  size_bytes     bigint,
  kind           text not null check (kind in ('inspiration', 'brand_asset')),
  created_at     timestamptz not null default now()
);

create index if not exists submission_assets_submission_idx on public.submission_assets (submission_id);

-- ---------------------------------------------------------------------------
-- Internal notes (admins only)
-- ---------------------------------------------------------------------------
create table if not exists public.internal_notes (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.submissions (id) on delete cascade,
  author_id      uuid references auth.users (id) on delete set null default auth.uid(),
  author_email   text,
  body           text not null check (char_length(body) between 1 and 10000),
  created_at     timestamptz not null default now()
);

create index if not exists internal_notes_submission_idx on public.internal_notes (submission_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Status history (audit trail, written by trigger)
-- ---------------------------------------------------------------------------
create table if not exists public.status_history (
  id             bigint generated always as identity primary key,
  submission_id  uuid not null references public.submissions (id) on delete cascade,
  from_status    public.project_status,
  to_status      public.project_status not null,
  changed_by     uuid references auth.users (id) on delete set null,
  changed_at     timestamptz not null default now()
);

create index if not exists status_history_submission_idx on public.status_history (submission_id, changed_at desc);

create or replace function public.track_submission_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.status_history (submission_id, from_status, to_status, changed_by)
  values (new.id, null, new.status, auth.uid());
  return new;
end;
$$;

drop trigger if exists submissions_status_insert on public.submissions;
create trigger submissions_status_insert
  after insert on public.submissions
  for each row execute function public.track_submission_status();

-- BEFORE UPDATE so updated_at is set on the row being written.
create or replace function public.touch_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    insert into public.status_history (submission_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());
  end if;
  return new;
end;
$$;

drop trigger if exists submissions_touch on public.submissions;
create trigger submissions_touch
  before update on public.submissions
  for each row execute function public.touch_submission();

-- Admins may only change workflow fields, never the client's answers.
create or replace function public.guard_submission_update()
returns trigger
language plpgsql
as $$
begin
  if new.reference    is distinct from old.reference
  or new.draft_id     is distinct from old.draft_id
  or new.client_id    is distinct from old.client_id
  or new.answers      is distinct from old.answers
  or new.created_at   is distinct from old.created_at then
    raise exception 'Only the status of a submission can be changed';
  end if;
  return new;
end;
$$;

drop trigger if exists submissions_guard on public.submissions;
create trigger submissions_guard
  before update on public.submissions
  for each row execute function public.guard_submission_update();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.admins            enable row level security;
alter table public.clients           enable row level security;
alter table public.submissions       enable row level security;
alter table public.submission_assets enable row level security;
alter table public.internal_notes    enable row level security;
alter table public.status_history    enable row level security;

-- Remove default broad grants; re-grant only what policies need.
revoke all on public.admins, public.clients, public.submissions,
  public.submission_assets, public.internal_notes, public.status_history
  from anon, authenticated;

grant select on public.admins to authenticated;
grant select on public.clients to authenticated;
grant select, update (status) on public.submissions to authenticated;
grant select on public.submission_assets to authenticated;
grant select, insert, delete on public.internal_notes to authenticated;
grant select on public.status_history to authenticated;

drop policy if exists "admins read self" on public.admins;
create policy "admins read self" on public.admins
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists "admins read clients" on public.clients;
create policy "admins read clients" on public.clients
  for select to authenticated using (public.is_admin());

drop policy if exists "admins read submissions" on public.submissions;
create policy "admins read submissions" on public.submissions
  for select to authenticated using (public.is_admin());

drop policy if exists "admins update submissions" on public.submissions;
create policy "admins update submissions" on public.submissions
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins read assets" on public.submission_assets;
create policy "admins read assets" on public.submission_assets
  for select to authenticated using (public.is_admin());

drop policy if exists "admins read notes" on public.internal_notes;
create policy "admins read notes" on public.internal_notes
  for select to authenticated using (public.is_admin());

drop policy if exists "admins write notes" on public.internal_notes;
create policy "admins write notes" on public.internal_notes
  for insert to authenticated
  with check (public.is_admin() and author_id = auth.uid());

drop policy if exists "authors delete notes" on public.internal_notes;
create policy "authors delete notes" on public.internal_notes
  for delete to authenticated using (public.is_admin() and author_id = auth.uid());

drop policy if exists "admins read history" on public.status_history;
create policy "admins read history" on public.status_history
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Reference numbers: BC-YYMM-XXXXXX (no ambiguous characters)
-- ---------------------------------------------------------------------------
create or replace function public.generate_reference()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i int;
begin
  loop
    candidate := 'BC-' || to_char(now() at time zone 'utc', 'YYMM') || '-';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(alphabet)), 1);
    end loop;
    exit when not exists (select 1 from public.submissions where reference = candidate);
  end loop;
  return candidate;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public submission RPC
-- ---------------------------------------------------------------------------
create or replace function public.submit_project_brief(
  p_draft_id uuid,
  p_answers  jsonb,
  p_files    jsonb default '[]'::jsonb,
  p_user_agent text default null
)
returns table (reference text, submitted_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing   public.submissions%rowtype;
  v_client_id  uuid;
  v_sub_id     uuid;
  v_ref        text;
  v_created    timestamptz;
  v_file       jsonb;
  v_path       text;
  c            jsonb := p_answers -> 'client';
  o            jsonb := p_answers -> 'overview';
  t            jsonb := p_answers -> 'timeline';
  v_pref_date  date;
  v_launch     date;
begin
  if p_draft_id is null then
    raise exception 'Missing draft id' using errcode = '22023';
  end if;

  -- Idempotency: a retried submit returns the original reference.
  select * into v_existing from public.submissions s where s.draft_id = p_draft_id;
  if found then
    return query select v_existing.reference, v_existing.created_at;
    return;
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Invalid answers payload' using errcode = '22023';
  end if;
  if pg_column_size(p_answers) > 512 * 1024 then
    raise exception 'Submission is too large' using errcode = '22023';
  end if;
  if coalesce((p_answers -> 'review' ->> 'confirmed')::boolean, false) is not true then
    raise exception 'Please confirm the information is accurate' using errcode = '22023';
  end if;
  if coalesce(trim(o ->> 'projectName'), '') = '' then
    raise exception 'Project name is required' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 40 then
    raise exception 'Invalid file list' using errcode = '22023';
  end if;

  begin
    v_pref_date := nullif(t ->> 'preferredDate', '')::date;
    v_launch    := nullif(t ->> 'launchDate', '')::date;
  exception when others then
    raise exception 'Invalid date supplied' using errcode = '22023';
  end;

  -- Client constraints (email format, lengths) are enforced by CHECKs.
  insert into public.clients (full_name, company_name, email, phone, whatsapp, country, city, industry)
  values (
    trim(c ->> 'fullName'),
    trim(c ->> 'companyName'),
    lower(trim(c ->> 'email')),
    trim(c ->> 'phone'),
    nullif(trim(c ->> 'whatsapp'), ''),
    trim(c ->> 'country'),
    nullif(trim(c ->> 'city'), ''),
    trim(c ->> 'industry')
  )
  returning id into v_client_id;

  v_ref := public.generate_reference();

  insert into public.submissions (
    reference, draft_id, client_id, project_name, categories, pages, features,
    budget, urgency, preferred_date, launch_date, answers, user_agent
  ) values (
    v_ref,
    p_draft_id,
    v_client_id,
    left(trim(o ->> 'projectName'), 200),
    coalesce(array(select jsonb_array_elements_text(p_answers -> 'category' -> 'categories')), '{}'),
    coalesce(array(select jsonb_array_elements_text(p_answers -> 'pages' -> 'pages')), '{}'),
    coalesce(array(select jsonb_array_elements_text(p_answers -> 'features' -> 'features')), '{}'),
    left(t ->> 'budget', 100),
    left(t ->> 'urgency', 100),
    v_pref_date,
    v_launch,
    p_answers,
    left(p_user_agent, 400)
  )
  returning id, created_at into v_sub_id, v_created;

  -- Attach uploaded files. Only paths inside this draft's folder that really
  -- exist in storage are accepted.
  for v_file in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    v_path := v_file ->> 'path';
    if v_path is null or v_path not like ('uploads/' || p_draft_id::text || '/%') then
      raise exception 'Invalid file reference' using errcode = '22023';
    end if;
    if not exists (
      select 1 from storage.objects so
      where so.bucket_id = 'project-assets' and so.name = v_path
    ) then
      raise exception 'An uploaded file could not be found. Please re-upload it.' using errcode = '22023';
    end if;
    insert into public.submission_assets (submission_id, storage_path, file_name, mime_type, size_bytes, kind)
    values (
      v_sub_id,
      v_path,
      left(coalesce(v_file ->> 'name', 'file'), 255),
      left(v_file ->> 'type', 120),
      nullif(v_file ->> 'size', '')::bigint,
      case when v_file ->> 'kind' = 'inspiration' then 'inspiration' else 'brand_asset' end
    )
    on conflict (storage_path) do nothing;
  end loop;

  return query select v_ref, v_created;
end;
$$;

revoke all on function public.submit_project_brief(uuid, jsonb, jsonb, text) from public;
grant execute on function public.submit_project_brief(uuid, jsonb, jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for client uploads
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-assets',
  'project-assets',
  false,
  15728640, -- 15 MB per file
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'image/heic',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'application/zip',
    'application/postscript',
    'application/illustrator',
    'image/vnd.adobe.photoshop'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone filling in the form may upload into uploads/<uuid>/<file>. They can
-- not overwrite (no update policy), list, read or delete anything.
drop policy if exists "brief uploads insert" on storage.objects;
create policy "brief uploads insert" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'project-assets'
    and (storage.foldername(name))[1] = 'uploads'
    and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and array_length(storage.foldername(name), 1) = 2
  );

drop policy if exists "admins read project assets" on storage.objects;
create policy "admins read project assets" on storage.objects
  for select to authenticated
  using (bucket_id = 'project-assets' and public.is_admin());

drop policy if exists "admins delete project assets" on storage.objects;
create policy "admins delete project assets" on storage.objects
  for delete to authenticated
  using (bucket_id = 'project-assets' and public.is_admin());

-- ---------------------------------------------------------------------------
-- Admin list view (respects the caller's RLS via security_invoker)
-- ---------------------------------------------------------------------------
create or replace view public.submission_index
with (security_invoker = true) as
select
  s.id,
  s.reference,
  s.project_name,
  s.categories,
  s.status,
  s.budget,
  s.urgency,
  s.launch_date,
  s.created_at,
  s.updated_at,
  c.full_name    as client_name,
  c.company_name,
  c.email,
  c.phone,
  c.country,
  (select count(*) from public.submission_assets a where a.submission_id = s.id) as file_count,
  (select count(*) from public.internal_notes n where n.submission_id = s.id) as note_count
from public.submissions s
join public.clients c on c.id = s.client_id;

revoke all on public.submission_index from anon, authenticated;
grant select on public.submission_index to authenticated;
