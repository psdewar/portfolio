-- Run after 025. When a Facebook live was made, and how many in a row were replaced or refused.
-- Also until when only one comment stream is opened at a time.
-- And when the comment stream last failed, and the early reads made for it.
-- And when each platform last said a channel is on air, or is not.
-- Additive, safe to re-run. Until it runs, a replacement has no growing wait, and after the chat
-- server was away the live page can ring for a channel that is fine.

alter table facebook_live_videos add column if not exists made_at timestamptz not null default now();
alter table facebook_live_videos add column if not exists replaced smallint not null default 0;
alter table facebook_live_videos add column if not exists refused smallint not null default 0;
alter table facebook_live_videos add column if not exists comments_single_until timestamptz;
alter table facebook_live_videos add column if not exists stream_failed_at timestamptz;
alter table facebook_live_videos add column if not exists early_read_at timestamptz;
alter table facebook_live_videos add column if not exists early_budget_at timestamptz;

-- Kept here so the site can read it while the chat server is away. Times in ms.
create table if not exists live_channel_marks (
  path text not null check (path in ('live', 'rehearsal')),
  channel text not null check (channel in ('youtube', 'facebook', 'twitch', 'instagram')),
  on_at bigint,
  off_at bigint,
  primary key (path, channel)
);

alter table live_channel_marks enable row level security;
