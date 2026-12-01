-- Run this in Supabase SQL Editor. Not applied automatically.
-- The host's required "I'll spread the word and arrange the venue space" checkbox on /book.

alter table booking_requests add column if not exists agreed boolean not null default false;
