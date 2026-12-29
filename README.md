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

The image installs with `npm ci --ignore-scripts` and runs as a non-root user. `.env.example`
lists the environment variables that exist (a site without sign-in or data needs none) and whether
each is read when the image is built or when it runs.

## Deploy

Any host that builds a Dockerfile works: build with the `Dockerfile` in the root and expose port
3000. Hosts that build with Node can run `npm ci`, `npm run build` and `npm start` instead.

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

This site uses Redis. `docker compose up -d --build` starts both.
On another host, run Redis (append only file on, eviction off) and set `REDIS_URL`.

With several copies of the site, give them all one Redis: it shares the rate limits and cache clears.

While Redis is down the pages keep working (read fresh each time), and steps that send or save answer
"please try again later". `/api/health` reports it. Content cache: `CACHE_SECONDS` and `CACHE_VERSION`
(`.env.example`). With a mail service, `ALERT_EMAIL` is told after 30 seconds.
