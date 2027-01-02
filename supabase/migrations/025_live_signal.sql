-- Run after 024. What the relay last heard and saw on each path, null when not checked.
-- Additive, safe to re-run. Until it runs, the live page says sound and picture are not checked.

alter table livestream_settings add column if not exists live_signal jsonb;
alter table livestream_settings add column if not exists rehearsal_signal jsonb;
