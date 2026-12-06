# infra — jerome-arfouche.ca

Production runs on the shared DigitalOcean droplet described in
`~/Code/util/infra/` (OS, nginx globals, backups, restore). This directory is
everything specific to this site. Facts as of 2026-10-23.

## Where it lives

| | |
|---|---|
| Domain | `jerome-arfouche.ca` only — `jerome-arfouche.com` no longer points at this server |
| Stack | Plain HTML/CSS/JS built locally into `static/` and committed; nginx serves it. PHP-FPM is only there to answer probes |
| Site root | `/home/forge/portfolio/current` -> `releases/<id>/` (the contents of `static/`, 4 kept). The old directory `/home/forge/jerome-arfouche.ca/` is unused after the cutover and can be deleted |
| TLS | Let's Encrypt via Forge, renewed Fri 17:12 (`/root/.letsencrypt-renew/3679037`) |
| Runs as | `forge` |

No daemons, cron jobs or database.

## Files here

| File | Purpose | Applied how |
|---|---|---|
| `deploy.conf` | The server's `/etc/deploy/apps/portfolio.conf` for the CI deploy script | Installed by hand; `./snapshot.sh` flags drift |
| `forge_deploy.sh` | The old Forge deploy script, kept until Forge is removed | — |
| `nginx.conf` | The vhost (`/etc/nginx/sites-available/jerome-arfouche.ca`) | By hand; `./snapshot.sh` flags drift |
| `forge-conf/` | Forge-generated includes, read-only reference | Refreshed by `./snapshot.sh` — except `before/ssl_redirect.conf`, hand-edited to `include snippets/http-redirect.conf` (bot rules before the 80 → 443 redirect), so it is a `check` file: Forge may regenerate it, re-apply if `./snapshot.sh` shows DRIFT |
| `env.example` | Names of the variables in the server-side `.env` | — |
| `manifest`, `snapshot.sh` | What to compare with the server, and the script | `./snapshot.sh` |

## Server layout

```
/home/forge/portfolio/
  current -> releases/<id>
  releases/<id>/
    index.html, robots.txt, sitemap-llm.xml, ai/, .well-known/ai.txt   from static/
    fonts      -> /mnt/data-volume/fonts
    ico        -> /mnt/data-volume/ico
    resume.pdf -> /mnt/data-volume/resume.pdf
```

The three symlinks come from `scripts/prepare-deploy.js` (they're in the committed `static/` and shipped as
symlinks); the large assets live on the block volume so they aren't in git. There is no `.env` any more.
`.well-known/ai.txt` was never on the server under Forge (`rsync static/*` skips dotfiles); the new deploy ships it.

## Deploy

1. Push to `master` -> `.github/workflows/deploy.yml` (environment `production`, no CI gate) packs the committed
   `static/` and pipes it over SSH to `forge@<host>` running the forced command `deploy portfolio`
   (`~/Code/util/infra/deploy/`, key `DEPLOY_SSH_KEY`, host key pinned in `DEPLOY_KNOWN_HOSTS`, host in the
   variable `DEPLOY_HOST`).
2. `deploy` unpacks into `/home/forge/portfolio/releases/<timestamp>/`, swaps `current`, runs the local health
   check and rolls back if it fails. Nothing is built on the server and nothing needs a reload.
3. Rollback: the same key with the command `rollback`, or redeploy an older commit.

Run `pnpm build` and commit `static/` before pushing: CI ships what is committed.

## nginx

`nginx.conf` is self-contained: it sets its own TLS protocols/ciphers, security headers, gzip, long-lived caching
for fonts/images, the GEO/AI-crawler locations (`/.well-known/ai.txt`, `/ai/`, `/sitemap-llm.xml`) and its own
error log (`/var/log/nginx/jerome-arfouche.ca-error.log`; access log off). Shared pieces come from
`~/Code/util/infra/nginx/` (`snippets/bot-mitigation.conf`, the `portfolio_api` zone — commented out).
The PHP block points at `php8.5-fpm.sock` (it said 8.3 here before — that socket no longer exists).

`forge-conf/` holds `before/redirect.conf` (`www.` → apex, 301), `before/ssl_redirect.conf` (80 → 443) and
`server/letsencrypt_challenge.conf` (ACME alias to `/home/forge/.letsencrypt`).

## Leaving Forge — what needs a new owner

- **vhost includes** — inline the `before/` redirects, drop the `# FORGE …` include lines.
- **TLS** — Forge-managed `ssl_certificate` paths (`/etc/nginx/ssl/jerome-arfouche.ca/<cert-id>/`), rewritten on
  every renewal; keep `/.well-known/acme-challenge/` served from `/home/forge/.letsencrypt/`.
