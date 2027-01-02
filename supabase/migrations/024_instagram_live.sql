-- Instagram lives made by the site: the token and the current live per audience.
-- Comments are read with this token too: comments_next_at and comments_media work as on
-- instagram_account, and comments_primary_next_at is set while its reads fail (backup in use).
-- Additive, safe to re-run. New tables hold secrets: RLS on, no policies, service role only.

create table if not exists instagram_live_account (
  id int primary key default 1 check (id = 1),
  access_token text not null,
  user_id text not null,
  username text not null,
  updated_at timestamptz not null default now(),
  comments_next_at timestamptz,
  comments_media text,
  comments_primary_next_at timestamptz,
  refused_at timestamptz
);

alter table instagram_live_account enable row level security;

-- state: preview and started follow a live; over means none until the camera restarts;
-- manual means this run uses the pasted key. live_id and stream_url are empty without a live.
-- run_since is when the camera run began. updated_at is when the next status read is due, or for
-- over and manual, when the camera was last seen.
create table if not exists instagram_live_videos (
  kind text primary key check (kind in ('public', 'practice')),
  live_id text not null,
  stream_url text not null,
  title text not null default '',
  state text not null check (state in ('preview', 'started', 'over', 'manual')),
  run_since bigint,
  updated_at timestamptz not null default now()
);

-- When the relay last said its sender for this live was up, in ms. Empty when it last did not.
alter table instagram_live_videos add column if not exists healthy_at bigint;
-- When each create that got no answer was asked, in ms: the live it may have made is ended once seen.
alter table instagram_live_videos add column if not exists lost_asks bigint[];

alter table instagram_live_videos enable row level security;

-- The Instagram line the relay was last given, so a poll that cannot read the tables above can repeat it.
alter table livestream_settings add column if not exists live_instagram_line text;
alter table livestream_settings add column if not exists rehearsal_instagram_line text;

-- Set when the relay, after End, says it runs no sender. The page then says our video stopped.
alter table livestream_settings add column if not exists live_sender_stopped_at timestamptz;
alter table livestream_settings add column if not exists rehearsal_sender_stopped_at timestamptz;

-- The last comment read of each platform, for the on air screen. No recent row means not being read.
create table if not exists live_comment_reads (
  path text not null check (path in ('live', 'rehearsal')),
  channel text not null check (channel in ('youtube', 'facebook', 'twitch', 'instagram')),
  failing boolean not null,
  read_at timestamptz not null,
  primary key (path, channel)
);

alter table live_comment_reads enable row level security;
