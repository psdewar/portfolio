-- Run this in Supabase SQL Editor. Not applied automatically.
-- 'publishing' marks a request claimed by one publish click, so a second click or tab cannot create a second show.

alter table booking_requests drop constraint if exists booking_requests_status_check;
alter table booking_requests add constraint booking_requests_status_check
  check (status in ('requested','touched','publishing','published','archived'));
