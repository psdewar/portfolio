-- /verse/[token] invites: who, which song, the line on the page, on/off. Additive, safe to re-run.
-- RLS is enabled with no policies: service role only. Verses live in S3 under verses/<token>/.

create table if not exists verse_invites (
  token text primary key,
  name text not null,
  song text not null,
  line text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table verse_invites enable row level security;

-- WAV downloads per invite, capped at 2. verse_take_download counts one atomically and says whether it was allowed.
alter table verse_invites add column if not exists downloads int not null default 0;

create or replace function verse_take_download(p_token text, p_max int default 2)
returns boolean
language sql
security definer
set search_path = public
as $$
  with taken as (
    update verse_invites set downloads = downloads + 1
    where token = p_token and active and downloads < p_max
    returning 1
  )
  select exists (select 1 from taken);
$$;

revoke all on function verse_take_download(text, int) from public, anon, authenticated;
grant execute on function verse_take_download(text, int) to service_role;
