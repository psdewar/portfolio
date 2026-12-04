-- Run this in Supabase SQL Editor. Not applied automatically.
-- /sign/[token] letters: definition, passcode hash, attempt lockout, signed state. Purely additive.
-- RLS is enabled with no policies: service role only. PDFs live in the private 'sign-letters' bucket.

create table if not exists sign_letters (
  token text primary key,
  slug text not null unique,
  signer_name text not null,
  title text not null,
  definition jsonb not null,
  pass_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  signed_at timestamptz,
  pdf_path text
);

alter table sign_letters enable row level security;

insert into storage.buckets (id, name, public)
values ('sign-letters', 'sign-letters', false)
on conflict (id) do nothing;
