-- NomNom: run this file once in Supabase Dashboard → SQL Editor.
-- Also enable Authentication → Providers → Anonymous.

create extension if not exists pgcrypto;

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique check (invite_code ~ '^NOM-[A-Z0-9]{6}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'completed')),
  selected_recipe jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);

create table if not exists public.session_members (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  mood text check (mood in ('Pasta', 'Noodles', 'Rice dishes', 'Curry', 'Tacos')),
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

create table if not exists public.swipes (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  recipe_id text not null,
  decision boolean not null,
  recipe jsonb not null,
  created_at timestamptz not null default now(),
  primary key (session_id, user_id, recipe_id)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  recipe_id text not null,
  recipe jsonb not null,
  created_at timestamptz not null default now(),
  unique (session_id, recipe_id)
);

create table if not exists public.saved_dinners (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  saved_by uuid not null references auth.users(id) on delete cascade,
  recipe_id text not null,
  recipe jsonb not null,
  created_at timestamptz not null default now(),
  unique (session_id, saved_by, recipe_id)
);

alter table public.sessions enable row level security;
alter table public.session_members enable row level security;
alter table public.swipes enable row level security;
alter table public.matches enable row level security;
alter table public.saved_dinners enable row level security;

create or replace function public.is_session_member(target_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.session_members
    where session_id = target_session and user_id = auth.uid()
  );
$$;

create policy "members read sessions" on public.sessions for select to authenticated
  using (public.is_session_member(id));
create policy "members read members" on public.session_members for select to authenticated
  using (public.is_session_member(session_id));
create policy "members read swipes" on public.swipes for select to authenticated
  using (public.is_session_member(session_id));
create policy "members read matches" on public.matches for select to authenticated
  using (public.is_session_member(session_id));
create policy "members read saved dinners" on public.saved_dinners for select to authenticated
  using (public.is_session_member(session_id));
create policy "members save dinners" on public.saved_dinners for insert to authenticated
  with check (saved_by = auth.uid() and public.is_session_member(session_id));
create policy "owners delete saved dinners" on public.saved_dinners for delete to authenticated
  using (saved_by = auth.uid());

create or replace function public.create_session(invite_code_input text)
returns public.sessions language plpgsql security definer set search_path = public as $$
declare created_session public.sessions;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  insert into public.sessions (invite_code, owner_id)
  values (invite_code_input, auth.uid())
  returning * into created_session;
  insert into public.session_members (session_id, user_id)
  values (created_session.id, auth.uid());
  return created_session;
end;
$$;

create or replace function public.join_session(invite_code_input text)
returns public.sessions language plpgsql security definer set search_path = public as $$
declare joined_session public.sessions;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into joined_session from public.sessions
  where invite_code = invite_code_input and expires_at > now();
  if joined_session.id is null then raise exception 'Invite is invalid or expired'; end if;
  if not exists (select 1 from public.session_members where session_id = joined_session.id and user_id = auth.uid())
     and (select count(*) from public.session_members where session_id = joined_session.id) >= 2 then
    raise exception 'This dinner session already has two people';
  end if;
  insert into public.session_members (session_id, user_id)
  values (joined_session.id, auth.uid()) on conflict do nothing;
  return joined_session;
end;
$$;

create or replace function public.record_swipe(
  target_session uuid, target_recipe_id text, target_decision boolean, target_recipe jsonb
)
returns boolean language plpgsql security definer set search_path = public as $$
declare is_match boolean := false;
begin
  if not public.is_session_member(target_session) then raise exception 'Not a session member'; end if;
  insert into public.swipes (session_id, user_id, recipe_id, decision, recipe)
  values (target_session, auth.uid(), target_recipe_id, target_decision, target_recipe)
  on conflict (session_id, user_id, recipe_id) do update
  set decision = excluded.decision, recipe = excluded.recipe, created_at = now();
  if target_decision and (select count(*) from public.swipes
      where session_id = target_session and recipe_id = target_recipe_id and decision) = 2 then
    insert into public.matches (session_id, recipe_id, recipe)
    values (target_session, target_recipe_id, target_recipe)
    on conflict (session_id, recipe_id) do nothing;
    is_match := true;
  end if;
  return is_match;
end;
$$;

create or replace function public.complete_dinner(target_session uuid, target_recipe jsonb)
returns public.sessions language plpgsql security definer set search_path = public as $$
declare completed_session public.sessions;
declare chosen_recipe_id text;
begin
  if not public.is_session_member(target_session) then raise exception 'Not a session member'; end if;
  chosen_recipe_id := target_recipe->>'id';
  if chosen_recipe_id is null or chosen_recipe_id = '' then raise exception 'A recipe is required'; end if;
  update public.sessions set status = 'completed', selected_recipe = target_recipe, completed_at = now()
  where id = target_session and status = 'active' returning * into completed_session;
  if completed_session.id is null then select * into completed_session from public.sessions where id = target_session; return completed_session; end if;
  insert into public.saved_dinners (session_id, saved_by, recipe_id, recipe)
  values (target_session, auth.uid(), chosen_recipe_id, target_recipe)
  on conflict (session_id, saved_by, recipe_id) do nothing;
  return completed_session;
end;
$$;

grant execute on function public.create_session(text) to authenticated;
grant execute on function public.join_session(text) to authenticated;
grant execute on function public.record_swipe(uuid, text, boolean, jsonb) to authenticated;
grant execute on function public.complete_dinner(uuid, jsonb) to authenticated;

create or replace function public.set_session_mood(target_session uuid, target_mood text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_session_member(target_session) then raise exception 'Not a session member'; end if;
  if target_mood is not null and target_mood not in ('Pasta', 'Noodles', 'Rice dishes', 'Curry', 'Tacos') then raise exception 'Invalid mood'; end if;
  update public.session_members set mood = target_mood where session_id = target_session and user_id = auth.uid();
end;
$$;
grant execute on function public.set_session_mood(uuid, text) to authenticated;

alter publication supabase_realtime add table public.sessions, public.session_members, public.matches, public.saved_dinners;
