-- NomNom shared mood migration.
-- Run once in Supabase Dashboard → SQL Editor.

alter table public.session_members
  add column if not exists mood text check (mood in ('Pasta', 'Noodles', 'Rice dishes', 'Curry', 'Tacos'));

create or replace function public.set_session_mood(target_session uuid, target_mood text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_session_member(target_session) then raise exception 'Not a session member'; end if;
  if target_mood is not null and target_mood not in ('Pasta', 'Noodles', 'Rice dishes', 'Curry', 'Tacos') then
    raise exception 'Invalid mood';
  end if;
  update public.session_members set mood = target_mood
  where session_id = target_session and user_id = auth.uid();
end;
$$;

grant execute on function public.set_session_mood(uuid, text) to authenticated;
