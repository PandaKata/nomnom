# Supabase SQL notes

SQL files are kept at repository root so they can be pasted directly into the Supabase SQL Editor. They document deployment history and are not read by the app at runtime.

For a new Supabase project, run `supabase-schema.sql`, then `supabase-manual-recipes.sql`, and configure an importer code. Run a legacy migration only when its related feature has not already been applied to the existing project.
