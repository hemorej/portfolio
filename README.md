# Portfolio
================

This is the code for my personal [website](https://jerome-arfouche.com). Open-sourced as a reference and code backup.

## Development

Requires [pnpm](https://pnpm.io) (v11+).

```sh
pnpm install
pnpm build        # minifies index.html → static/index.html
```

The build step is handled by `scripts/prepare-deploy.js` using `html-minifier-terser`. It also creates symlinks from `static/` into the production volume (`/mnt/data-volume`) for large assets (`resume.pdf`, `ico/`, `fonts/`) that are stored outside the repo.

## Deployment

Every push to `master` deploys via GitHub Actions: the workflow packs the pre-built `static/` directory and sends it over SSH to the droplet, which unpacks it into a new release and switches `current` (see `infra/README.md`). The `static/` build must be committed before merging to `master`.

## Supply-chain safety

Two GitHub Actions run on any PR touching `package.json` or `pnpm-lock.yaml`:

- **`dependency-integrity.yml`** — `pnpm install --frozen-lockfile` (fails if the lockfile drifts from `package.json`) plus `pnpm audit` for known CVEs.
- **`dependency-publisher-check.yml`** — runs `scripts/check-new-publishers.mjs`, which flags any newly-introduced dependency version published to npm by an account with no recent prior releases of that package (the hijacked-maintainer pattern). Heuristic, not proof — a flag means "verify against the project's official releases".
