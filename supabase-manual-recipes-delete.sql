-- Adds ownership and deletion support to the NomNom manual recipe importer.
-- Run this once in Supabase Dashboard → SQL Editor.

alter table public.manual_recipes add column if not exists created_by uuid references auth.users(id);

drop policy if exists "authors delete own manual recipes" on public.manual_recipes;
create policy "authors delete own manual recipes"
  on public.manual_recipes for delete to authenticated using (created_by = auth.uid());

create or replace function public.add_manual_recipe(
  access_code text, recipe_name text, recipe_dish text, recipe_minutes integer,
  recipe_description text, recipe_image_url text, recipe_source_url text,
  recipe_ingredients jsonb, recipe_method jsonb, recipe_warnings jsonb
)
returns public.manual_recipes language plpgsql security definer set search_path = public as $$
declare created_recipe public.manual_recipes;
declare configured_hash text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select access_code_hash into configured_hash from public.recipe_importer_settings where singleton = true;
  if configured_hash is null then raise exception 'Importer code is not configured'; end if;
  if not (configured_hash = extensions.crypt(access_code, configured_hash)) then raise exception 'Invalid importer code'; end if;
  insert into public.manual_recipes (name, dish, minutes, description, image_url, source_url, ingredients, method, warnings, created_by)
  values (recipe_name, recipe_dish, recipe_minutes, recipe_description, nullif(recipe_image_url, ''), nullif(recipe_source_url, ''), recipe_ingredients, recipe_method, recipe_warnings, auth.uid())
  returning * into created_recipe;
  return created_recipe;
end;
$$;
