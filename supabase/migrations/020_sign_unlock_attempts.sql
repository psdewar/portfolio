-- Run this in Supabase SQL Editor. Not applied automatically.
-- Atomic passcode attempt counter for /sign/[token]. Additive: one column and one function on sign_letters.
-- Each call takes the row lock, so concurrent guesses are counted one at a time.
-- 5 attempts then a 15 minute lock; 30 lifetime misses lock the token until reset by hand
-- (update sign_letters set total_failed = 0, failed_attempts = 0, locked_until = null where token = '...').

alter table sign_letters add column if not exists total_failed int not null default 0;

create or replace function sign_try_unlock(
  p_token text,
  p_max int default 5,
  p_lock_minutes int default 15,
  p_hard int default 30
)
returns table(status text, attempts int, retry_seconds int)
language plpgsql
security definer
set search_path = public
as $$
declare
  r sign_letters%rowtype;
  n int;
begin
  select * into r from sign_letters where token = p_token for update;
  if not found then
    return query select 'missing'::text, 0, 0;
    return;
  end if;
  if r.total_failed >= p_hard then
    return query select 'dead'::text, r.failed_attempts, 0;
    return;
  end if;
  if r.locked_until is not null and r.locked_until > now() then
    return query select 'locked'::text, r.failed_attempts, ceil(extract(epoch from (r.locked_until - now())))::int;
    return;
  end if;
  n := r.failed_attempts + 1;
  update sign_letters
    set failed_attempts = case when n >= p_max then 0 else n end,
        total_failed = total_failed + 1,
        locked_until = case when n >= p_max then now() + make_interval(mins => p_lock_minutes) else null end
    where token = p_token;
  return query select 'ok'::text, case when n >= p_max then 0 else n end, 0;
end;
$$;

revoke all on function sign_try_unlock(text, int, int, int) from public, anon, authenticated;
grant execute on function sign_try_unlock(text, int, int, int) to service_role;
