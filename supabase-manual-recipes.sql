-- NomNom manual recipe importer.
-- Run once in Supabase Dashboard → SQL Editor.
-- Then set a private importer code in the last UPDATE statement.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.manual_recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  dish text not null check (dish in ('Pasta', 'Noodles', 'Rice dishes', 'Curry', 'Tacos', 'Anything')),
  minutes integer not null check (minutes between 1 and 300),
  description text not null default '',
  image_url text,
  source_url text,
  ingredients jsonb not null default '[]'::jsonb,
  method jsonb not null default '[]'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  is_published boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.manual_recipes enable row level security;
create policy "authenticated users read published manual recipes"
  on public.manual_recipes for select to authenticated using (is_published = true);
create policy "authors delete own manual recipes"
  on public.manual_recipes for delete to authenticated using (created_by = auth.uid());

create table if not exists public.recipe_importer_settings (
  singleton boolean primary key default true check (singleton),
  access_code_hash text not null
);

create or replace function public.add_manual_recipe(
  access_code text,
  recipe_name text,
  recipe_dish text,
  recipe_minutes integer,
  recipe_description text,
  recipe_image_url text,
  recipe_source_url text,
  recipe_ingredients jsonb,
  recipe_method jsonb,
  recipe_warnings jsonb
)
returns public.manual_recipes language plpgsql security definer set search_path = public as $$
declare created_recipe public.manual_recipes;
declare configured_hash text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select access_code_hash into configured_hash from public.recipe_importer_settings where singleton = true;
  if configured_hash is null then
    raise exception 'Importer code is not configured';
  end if;
  if not (configured_hash = extensions.crypt(access_code, configured_hash)) then
    raise exception 'Invalid importer code';
  end if;
  insert into public.manual_recipes (name, dish, minutes, description, image_url, source_url, ingredients, method, warnings, created_by)
  values (recipe_name, recipe_dish, recipe_minutes, recipe_description, nullif(recipe_image_url, ''), nullif(recipe_source_url, ''), recipe_ingredients, recipe_method, recipe_warnings, auth.uid())
  returning * into created_recipe;
  return created_recipe;
end;
$$;

grant execute on function public.add_manual_recipe(text, text, text, integer, text, text, text, jsonb, jsonb, jsonb) to authenticated;

-- Choose your own private code and replace CHANGE-THIS-CODE before running this statement.
-- insert into public.recipe_importer_settings (singleton, access_code_hash)
-- values (true, extensions.crypt('CHANGE-THIS-CODE', extensions.gen_salt('bf')))
-- on conflict (singleton) do update set access_code_hash = excluded.access_code_hash;
