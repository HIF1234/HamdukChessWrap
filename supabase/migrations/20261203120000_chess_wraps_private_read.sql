-- chess_wraps: stop public listing. A wrap is readable only by someone who
-- has its share link (an unguessable uuid), through get_chess_wrap().
-- Applied in two steps: the function first, then (once the app uses it)
-- the policy drop at the bottom.

create or replace function public.get_chess_wrap(wrap_id uuid)
returns setof public.chess_wraps
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.chess_wraps where id = wrap_id limit 1
$$;

revoke all on function public.get_chess_wrap(uuid) from public;
grant execute on function public.get_chess_wrap(uuid) to anon, authenticated;

-- Step 2 (after the app reads through get_chess_wrap):
drop policy if exists "Allow public read access to wraps" on public.chess_wraps;
