-- NomNom session completion migration.
-- Run once in Supabase Dashboard → SQL Editor.

alter table public.sessions
  add column if not exists status text not null default 'active' check (status in ('active', 'completed')),
  add column if not exists selected_recipe jsonb,
  add column if not exists completed_at timestamptz;

create or replace function public.complete_dinner(target_session uuid, target_recipe jsonb)
returns public.sessions language plpgsql security definer set search_path = public as $$
declare completed_session public.sessions;
declare chosen_recipe_id text;
begin
  if not public.is_session_member(target_session) then raise exception 'Not a session member'; end if;
  chosen_recipe_id := target_recipe->>'id';
  if chosen_recipe_id is null or chosen_recipe_id = '' then raise exception 'A recipe is required'; end if;

  update public.sessions
  set status = 'completed', selected_recipe = target_recipe, completed_at = now()
  where id = target_session and status = 'active'
  returning * into completed_session;

  if completed_session.id is null then
    select * into completed_session from public.sessions where id = target_session;
    return completed_session;
  end if;

  insert into public.saved_dinners (session_id, saved_by, recipe_id, recipe)
  values (target_session, auth.uid(), chosen_recipe_id, target_recipe)
  on conflict (session_id, saved_by, recipe_id) do nothing;

  return completed_session;
end;
$$;

grant execute on function public.complete_dinner(uuid, jsonb) to authenticated;

alter publication supabase_realtime add table public.sessions;
