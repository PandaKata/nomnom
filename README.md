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

The app uses anonymous Supabase authentication for pair sessions, real-time matches, shared saves and recipe imports. Enable **Anonymous sign-ins** in Supabase Authentication before testing. The database schema is already configured in the connected Supabase project.

The optional server-side metadata extractor is in `supabase/functions/link-preview/`.
