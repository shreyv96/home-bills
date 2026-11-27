# Home Bills

A small installable web app (PWA) for a household's rent, utilities and subscriptions: due-date and renewal alerts, monthly spend, and a 6-month cash-out view. Data is stored in Supabase and synced live between everyone in the household.

## Setup

1. Create a free Supabase project. In **SQL Editor**, run `supabase-setup.sql` with your household's emails filled in.
2. In **Authentication → Users**, add a user for each person (tick *Auto confirm*). Then turn off new sign-ups under **Authentication → Sign In / Providers**.
3. Put the project URL and the anon (or publishable) key in `config.js`. That key is public by design: access is limited to the household emails by row-level security.
4. Host the folder on any static host. With GitHub Pages, go to **Settings → Pages**, set the source to *Deploy from a branch*, and choose `main` and `/ (root)`.
5. Open the site on each phone and add it to the home screen (Safari: Share → Add to Home Screen; Chrome: menu → Install app).

## Files

- `index.html`, `app.js`: the app
- `config.js`: Supabase connection settings
- `sw.js`, `manifest.webmanifest`, icons: home-screen install and offline startup
- `vendor/supabase.js`: supabase-js 2.118.0 (MIT)
