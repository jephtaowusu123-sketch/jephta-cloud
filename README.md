# JEPHTA CLOUD

JEPHTA CLOUD is a responsive, installable document library for Windows and mobile. It uses Supabase Auth and a private Supabase Storage bucket; uploaded documents are scoped to the signed-in user.

## Set up cloud storage

1. Create a Supabase project.
2. In the Supabase SQL Editor, run the contents of [`supabase-setup.sql`](./supabase-setup.sql). This creates a private `documents` bucket, limits files to 50 MB each, and adds per-user storage policies.
3. In Supabase **Authentication → Providers → Email**, enable email/password sign-in. Configure email confirmation to match how you want new accounts verified.
4. The project URL and publishable key are configured in [`config.js`](./config.js). Publishable keys are intended for browser apps; never put a secret or service-role key in this file.
5. Serve this folder from a static web host over HTTPS. For local development, any static server on `localhost` works.
6. Create an account and sign in. Install the app from the browser menu on Windows or mobile.

The project URL and publishable key are configured in `config.js`; the publishable key is intended to be visible in browser apps. Your sign-in session is kept in that browser's local storage so you can reopen the app without signing in each time. Signing in with the same account on another device shows the same cloud files.

## Publish on GitHub Pages

The included workflow deploys the static app to GitHub Pages whenever changes are pushed to `main`. Create a public GitHub repository, upload the app files, and enable **Settings → Pages → Build and deployment → GitHub Actions**. The first deployment provides the website URL. Add that URL to Supabase **Authentication → URL Configuration** as the site URL and an allowed redirect URL so confirmation links return to the app.

## Run locally

Use a static file server (the browser's `file://` mode does not support service workers). For example, with Python installed:

```powershell
py -m http.server 8000
```

Then open `http://localhost:8000`. Supabase must allow the URL you use in **Authentication → URL Configuration** if you enable email confirmation links.

## Current limits

- Each file is limited to 50 MB by the bucket settings.
- The library shows the first 100 files for an account.
- The browser needs an internet connection to sign in, upload, download, or delete files. The app shell itself is cached for reopening.
- Supabase free-tier project and storage limits apply.
