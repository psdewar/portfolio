-- Run this in Supabase SQL Editor. Not applied automatically.
-- /book requests, held for the artist to review before anything is published.
-- requested -> touched (call made) -> published (show created) or archived.
-- RLS is enabled with no policies: service role only, so contact details never reach anon.

create table if not exists booking_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status text not null default 'requested' check (status in ('requested','touched','published','archived')),
  touched_at timestamptz,
  published_slug text,
  name text not null,
  email text not null,
  phone text not null,
  organization text,
  venue text,
  address text,
  city text not null,
  region text not null,
  show_date date not null,
  doors text not null,
  payment text not null check (payment in ('honorarium','audience','both','unsure')),
  other_dates jsonb not null default '[]'::jsonb,
  contributions jsonb not null default '[]'::jsonb
);

create index if not exists booking_requests_status_created on booking_requests (status, created_at desc);

alter table booking_requests enable row level security;
