# moonmarks

Turborepo monorepo: Hono Worker API (Cloudflare Workers + D1 + Access) and a
React web app (Vite → Cloudflare Pages), sharing types via Hono RPC.

## Architecture

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the system design (C4 context +
container views, runtime/auth/deploy flows, and cross-cutting concerns). Each
workspace unit has its own co-located `ARCHITECTURE.md`
([api](apps/api/ARCHITECTURE.md) · [web](apps/web/ARCHITECTURE.md) ·
[shared](packages/shared/ARCHITECTURE.md) · [tokens](packages/tokens/ARCHITECTURE.md) ·
[ui](packages/ui/ARCHITECTURE.md) · [config](packages/config/ARCHITECTURE.md)).

## Prerequisites
- Node >= 24, pnpm 11 (`corepack enable`)
- A Cloudflare account + `wrangler login`

## Install
    pnpm install

## Local development
1. Create the local D1 database and apply migrations:
       pnpm --filter @moonmarks/api exec wrangler d1 create moonmarks
       # paste the printed database_id into apps/api/wrangler.jsonc
       pnpm --filter @moonmarks/api db:migrate:local
       pnpm --filter @moonmarks/api db:seed:local
2. Enable the dev auth bypass:
       cp apps/api/.dev.vars.example apps/api/.dev.vars   # ACCESS_DEV_BYPASS=true
3. Run everything:
       pnpm dev
   - API (wrangler dev): http://localhost:8787
   - Web (vite):        http://localhost:5173  (proxies /api → :8787)

## Deploy (Topology A — separate Worker + Pages)
1. Cloudflare Access: create ONE Access application scoped to the shared parent
   domain (e.g. `*.moonmarks.example.com`). Copy the Application Audience (AUD)
   tag into `apps/api/wrangler.jsonc` `ACCESS_AUD`, and set `ACCESS_TEAM_DOMAIN`
   to `https://<team>.cloudflareaccess.com`. Ensure `ACCESS_DEV_BYPASS` is
   `"false"` in the deployed config.
2. Remote D1: `pnpm --filter @moonmarks/api db:migrate:remote`
3. API Worker: `pnpm --filter @moonmarks/api deploy`  → api.moonmarks.<domain>
4. Web (Pages): build and deploy `apps/web/dist`:
       pnpm --filter @moonmarks/web build
       pnpm --filter @moonmarks/web deploy
   Set `VITE_API_URL=https://api.moonmarks.<domain>` in the Pages build env.

## Scripts (root)
- `pnpm build` · `pnpm dev` · `pnpm lint` · `pnpm fmt` · `pnpm typecheck` · `pnpm test`

## Git hooks (Lefthook)
Hooks install automatically on `pnpm install` (root `prepare` runs `lefthook install`):
- **pre-commit** — Biome auto-fixes staged files, then `turbo typecheck` + `turbo test`.
  Bypass a work-in-progress commit with `git commit --no-verify`.
- **post-checkout** — on branch switches (never in CI), syncs Node to `.nvmrc`
  (`lts/krypton`) via nvm, ensures pnpm via Corepack, and reinstalls only when a
  manifest changed.

## CI & automated dependency updates
- `.github/workflows/ci.yml` runs a `verify` job (install → lint → typecheck → test →
  build) on every PR and on pushes to `main`.
- Dependency updates come from Renovate (`renovate.json`) via the Mend Renovate
  GitHub App. **Two one-time setup steps by a maintainer with repo admin:**
  1. Enable the Mend Renovate app (https://github.com/apps/renovate) on the repo.
  2. Add a branch-protection rule on `main` requiring the `verify` check.
     **Required before automerge is safe** — Renovate automerges patch/minor
     devDependency updates, and without a required check they would merge unverified.
