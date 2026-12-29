# Test

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo-light.svg" alt="Nextomic" height="40">
</picture>

Built with Nextomic.

A Next.js website. Every page is finished HTML in `content/`, styles are in `public/css/`, and the
server in `app/` serves them.

## Run locally

```
npm ci
npm run build
npm start
```

The site is then on http://localhost:3000. Use `npm run dev` while editing.

## Run with Docker

```
docker build -t site .
docker run -p 3000:3000 site
```

## Settings

Copy `.env.example` to `.env` and fill in what your site uses, or set the same names in your host's
environment screen. Never commit `.env`. A change takes effect after a restart; values marked as read
when the image is built need a new build.

## Image

The image installs with `npm ci --ignore-scripts` and runs as a non-root user. `.env.example`
lists the environment variables that exist (a site without sign-in or data needs none) and whether
each is read when the image is built or when it runs.

## Deploy

Any host that builds a Dockerfile works: build with the `Dockerfile` in the root and expose port
3000. Hosts that build with Node can run `npm ci`, `npm run build` and `npm start` instead.
Point your domain at port 3000 and serve it over HTTPS.

## Data

Some pages show rows from your Supabase project. Set SUPABASE_URL and SUPABASE_ANON_KEY when the site
runs (see .env.example). Use the public anon key, never the secret admin key. The rows a visitor sees
are the rows your table's row-level security rules allow for them. Pages with rows are built for each
visit, so they are not cached between visitors.

## Sign-in

This site signs visitors in with your Supabase project. Set SUPABASE_ANON_KEY (the public anon key,
never the secret admin key) when the site runs; set SUPABASE_URL too when the image does not already
carry it. The image makes its own session secret; set SESSION_SECRET (32 characters or more) to keep
visitors signed in across new builds (see .env.example).

Steps that send an email link (magic link, password reset, sign-up confirmation, email change) also
need SITE_URL, the public address of this site. Add <SITE_URL>/api/auth/callback to the redirect
list of your Supabase project (Authentication, URL Configuration). A link works only in the browser
that asked for it, so a visitor who opens it on another device is sent to the sign-in page.

## Content

This site shows posts from your Supabase project. Set SUPABASE_ANON_KEY (the public anon key, never the
secret admin key) when the site runs; set SUPABASE_URL too when the image does not already carry it.
When you save a post, a signed request to /api/content refreshes this site at once (see .env.example).

## Comments

Visitors can comment on posts. Set COMMENTS_KEY when the site runs; your content tool shows it under
Settings, Linked sites. The key can only add comments, and it must stay on the server. Without it the
comments are shown, but new ones are refused.

## Media

The site's images, videos and files are not inside this project: they stay in your own storage
bucket, and `app/media/` sends each visitor to the right file. Set `MEDIA_S3_ACCESS_KEY_ID` and
`MEDIA_S3_SECRET_ACCESS_KEY` (a key that can read that bucket) in the host's environment so the site
can make short-lived links. If the bucket is public, set `MEDIA_PUBLIC_BASE_URL` instead and no keys
are needed. Keep the bucket's CORS rules for your site's address if scripts load the files.

## Redis

This site uses Redis for three things, all short-lived. Your data is not stored there.

- A send or a save runs once per click (kept 24 hours).
- Rate limits are shared by every copy of the site.
- A content cache clear reaches every copy of the site.

## Run with Docker Compose

1. Put your settings in `.env`, with `REDIS_PASSWORD` set to long random letters and digits
   (`openssl rand -hex 24`). Leave `REDIS_URL` empty.
2. Run `docker compose up -d --build`. It starts the site and its Redis, which keeps its records
   in a volume.
3. Open `/api/health`. It should answer `"redis":"up"`.

A hosting panel that takes a compose file works the same way: add the variables there and point the
domain at the service `site`, port `3000`.

| Port | What it is |
| --- | --- |
| `PORT` | Where the server listens. Fixed to 3000 by the compose file. |
| `SITE_PORT` | The host machine's port that leads to the site. Compose only. |

Redis has no public port: only the site reaches it.

## Run without Compose, or with several copies

Run one Redis (password, append only file on, eviction off) that every copy can reach privately, and
set the same `REDIS_URL` on each: `redis://:PASSWORD@HOST:6379`. Do not open Redis to the internet.

## When Redis is down

Pages keep working and are read fresh each time. Steps that send or save answer "please try again
later". `/api/health` reports it, and with a mail service `ALERT_EMAIL` is told after 30 seconds
and again when it is back.

## Content cache

On sites with CMS content, `CACHE_SECONDS` sets how long content is kept (0 keeps nothing) and
a new `CACHE_VERSION` drops everything kept after a restart.
