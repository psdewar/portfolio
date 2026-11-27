-- Run this in Supabase SQL Editor. Not applied automatically.
-- Do-not-email list. Every send path and Stay Connected insert skips these
-- addresses. RLS is enabled with no policies: service role only.

create table if not exists email_suppressions (
  email text primary key check (email = lower(email)),
  reason text not null check (reason in ('requested','bounced')),
  created_at timestamptz not null default now()
);

alter table email_suppressions enable row level security;
