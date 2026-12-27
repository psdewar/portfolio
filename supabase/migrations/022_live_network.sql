-- One live to four channels: Twitch, per-channel switches, relay health, tall feed, comment token.
-- Additive, safe to re-run. New tables hold tokens: RLS on, no policies, service role only.

alter table social_destinations drop constraint if exists social_destinations_platform_check;
alter table social_destinations add constraint social_destinations_platform_check
  check (platform in ('instagram', 'facebook', 'twitch'));

alter table livestream_settings add column if not exists tags text[] not null default '{}';
alter table livestream_settings add column if not exists greeting text not null default '';
alter table livestream_settings add column if not exists greeted_broadcast_id text;
alter table livestream_settings add column if not exists notified_at timestamptz;
alter table livestream_settings add column if not exists announced_since text;

-- The live form's More details.
alter table livestream_settings add column if not exists youtube_playlist_id text not null default '';
alter table livestream_settings add column if not exists youtube_playlisted text;
alter table livestream_settings add column if not exists paid_promotion boolean not null default false;
alter table livestream_settings add column if not exists twitch_labels text[] not null default '{}';

-- When Facebook comments may next be read: every few polls, later after a rate limit.
alter table facebook_live_videos add column if not exists comments_next_at timestamptz;

alter table youtube_accounts add column if not exists tall_ingest_url text;
alter table youtube_accounts add column if not exists tall_stream_name text;

create table if not exists live_channels (
  platform text primary key check (platform in ('youtube', 'facebook', 'twitch', 'instagram')),
  enabled boolean not null default true
);

create table if not exists relay_status (
  path text not null check (path in ('live', 'rehearsal')),
  platform text not null check (platform in ('youtube', 'facebook', 'twitch', 'instagram')),
  shape text not null check (shape in ('wide', 'tall')),
  state text not null check (state in ('sending', 'retrying')),
  updated_at timestamptz not null default now(),
  primary key (path, platform, shape)
);

create table if not exists twitch_account (
  id int primary key default 1 check (id = 1),
  access_token text not null,
  refresh_token text not null,
  user_id text not null,
  login text not null,
  updated_at timestamptz not null default now()
);

create table if not exists instagram_account (
  id int primary key default 1 check (id = 1),
  access_token text not null,
  user_id text not null,
  username text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- Comment reading: when next due, and which live setup it is following.
alter table instagram_account add column if not exists comments_next_at timestamptz;
alter table instagram_account add column if not exists comments_media text;

alter table live_channels enable row level security;
alter table relay_status enable row level security;
alter table twitch_account enable row level security;
alter table instagram_account enable row level security;
