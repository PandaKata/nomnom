# nom♥nom

NomNom ends the everyday dinner debate: two people swipe recipe ideas independently, and a dish becomes a match only when both say yes.

## Run locally

```bash
npm install
npm run build
```

Open `index.html` through a local web server, or run the mobile projects with Android Studio / Xcode after syncing.

```bash
npm run sync
```

## Supabase

The app uses anonymous Supabase authentication for pair sessions, real-time matches, shared saves and recipe imports. Enable **Anonymous sign-ins** in Supabase Authentication before testing.

SQL files are deployment history. They are not read by the app at runtime:

- `supabase-schema.sql` — core session, matching, completion and mood schema.
- `supabase-manual-recipes.sql` — clean setup for manual recipe imports.
- Remaining `supabase-*.sql` files — legacy migrations for projects created before those features existed.

The optional server-side metadata extractor is in `supabase/functions/link-preview/`.
