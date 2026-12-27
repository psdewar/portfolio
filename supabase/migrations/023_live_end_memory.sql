-- When End was pressed, kept here too for when the chat server does not answer.
-- Each holds until that time. Null means no live has been ended.
alter table livestream_settings
  add column if not exists live_ended_until timestamptz,
  add column if not exists rehearsal_ended_until timestamptz;
