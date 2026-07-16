# moonmarks — Monorepo Scaffold Design

**Date:** 2026-07-16
**Status:** Approved (pending spec review)
**Scope:** Production-grade monorepo scaffold + one end-to-end vertical slice (full CRUD on `items`). No further product features.

## Goal

Stand up a production-grade Turborepo monorepo wiring together the chosen stack and prove every named library works end-to-end via a single vertical slice: full CRUD on an `items` resource that flows D1 → Hono API → typed RPC client → TanStack Query → React UI (Base UI form, TanStack Table, Recharts chart), behind Cloudflare Access, with client UI state in Zustand and design tokens driving all styling.

**Explicitly out of scope:** any real "moonmarks" product feature beyond the `items` demo slice; user-generated auth flows beyond Cloudflare Access; multi-tenant concerns; CI/CD pipeline definitions (deploy is documented, not automated).

## Stack (fixed requirements)

| Concern | Choice |
| --- | --- |
| Backend framework | Hono |
| Runtime | Cloudflare Workers |
| Database | Cloudflare D1 |
| Auth | Cloudflare Access |
| Frontend | React 19+ + TypeScript 7 → Cloudflare Pages |
| Build tool | Vite + oxlint + oxfmt |
| Styling | Lightning CSS + CSS Modules + JSON-based design & semantic tokens |
| Server state | TanStack Query |
| Client state | Zustand |
| Routing | TanStack Router |
| UI components | Base UI (1.6) |
| Tables | TanStack Table |
| Charts | Recharts |
| Monorepo | Turborepo |

## Decisions (from brainstorming)

- **Repo layout:** `apps/*` + shared `packages/*` (config, tokens, ui, shared).
- **API contract:** Hono RPC — `apps/api` exports `AppType`, `apps/web` consumes it with the typed `hc` client. No codegen.
- **Token pipeline:** Style Dictionary — two-tier JSON (primitives → semantic) → `tokens.css` + `tokens.ts`.
- **Auth:** verify the `Cf-Access-Jwt-Assertion` JWT against team JWKS with a local dev bypass.
- **D1 data layer:** Drizzle ORM + drizzle-kit migrations.
- **Demo slice:** full CRUD on `items` (create + list + delete), exercising Table, Recharts, Query mutations, Zustand.
- **Topology:** A — standalone Worker API (`api.moonmarks.<domain>`) + web on CF Pages (`moonmarks.<domain>`), both behind one Cloudflare Access app on the shared parent domain.

### Picked defaults (vetoable, none vetoed)

- Package manager: **pnpm** (workspaces).
- JWT verification library: **`jose`**.
- TanStack Router: **file-based** routing via the router Vite plugin.

## Repository layout

```
moonmarks/
├─ apps/
│  ├─ api/          Hono Worker · Drizzle · D1 · CF Access · exports AppType
│  └─ web/          React + TS · Vite · Router/Query/Zustand · → CF Pages
├─ packages/
│  ├─ config/       shared tsconfig, oxlint, oxfmt, base vite config
│  ├─ tokens/       Style Dictionary: JSON tokens → tokens.css + tokens.ts
│  ├─ ui/           Base UI components, styled with CSS Modules + tokens
│  └─ shared/       Zod schemas + inferred domain types (Item, CreateItem, …)
├─ turbo.json
├─ pnpm-workspace.yaml
├─ package.json     (root scripts, private)
└─ docs/superpowers/specs/
```

Workspace scope: `@moonmarks/*`.

**Boundary rationale:**
- `shared` — the single source of truth for domain schemas. The API validates request bodies against these Zod schemas; the web forms validate against the *same* schemas. No drift.
- `tokens` — pure build artifact producer; consumed by `ui` and `web`. No runtime logic.
- `ui` — Base UI wrappers styled via CSS Modules + token custom properties. Consumed by `web`.
- `config` — centralizes tooling config so apps stay thin.
- `apps/api` — its exported `AppType` *is* the API contract; no separate contract package needed.

## Component: `apps/api` (Hono Worker)

**Responsibility:** expose an authenticated JSON API over D1.

- **Routes** (all under `/api`):
  - `GET  /api/me` → `{ email, sub }` from the authenticated Access identity.
  - `GET  /api/health` → `{ status: "ok", db: boolean }` (pings D1).
  - `GET  /api/items` → `Item[]`.
  - `POST /api/items` → creates an item; body validated via `CreateItem` schema; returns the created `Item`.
  - `DELETE /api/items/:id` → deletes; returns `{ id }` or 404.
- **Data layer:** Drizzle ORM over D1.
  - `db/schema.ts`: `items` table — `id` (text, uuid), `title` (text), `category` (text), `value` (integer), `createdAt` (integer, epoch ms).
  - `drizzle-kit` generates SQL migrations into `migrations/`; applied via `wrangler d1 migrations apply`.
  - `seed` script inserts demo rows so the table/chart render immediately.
- **Cloudflare Access middleware** (`middleware/access.ts`):
  - Reads `Cf-Access-Jwt-Assertion` header.
  - Verifies signature against team JWKS (`https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`) using `jose`, checks `aud` equals the Access app AUD tag and issuer equals the team domain.
  - On success sets `c.set('user', { email, sub })`; on failure returns 401.
  - **Dev bypass:** when `ACCESS_DEV_BYPASS === "true"` (local only), skip verification and inject `{ email: DEV_USER_EMAIL, sub: "dev" }`.
- **Error handling:** central `app.onError` returns uniform `{ error: { code, message } }`. Validation failure → 400; Access failure → 401; missing row → 404; unexpected → 500.
- **Exports:** `export type AppType = typeof app` for RPC consumption.
- **Config:** `wrangler.toml` declares the D1 binding and vars (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ACCESS_DEV_BYPASS`, `DEV_USER_EMAIL`). Secrets via `wrangler secret` / `.dev.vars` locally.

## Component: API ↔ web contract (Hono RPC)

- `apps/api` exposes `AppType` through a type-only package export (`@moonmarks/api`).
- `apps/web` imports it type-only and constructs `hc<AppType>(baseURL, { init: { credentials: "include" } })` so the Access cookie is sent.
- No codegen; route definitions are the contract.
- Request/response domain types (`Item`, `CreateItem`) live in `@moonmarks/shared` as Zod schemas + inferred types, imported by both apps.

## Component: `apps/web` (React app)

**Responsibility:** authenticated dashboard rendering the `items` slice.

- **Build:** Vite + `@vitejs/plugin-react`. CSS via Vite's built-in Lightning CSS transform + CSS Modules (`*.module.css`). Global `tokens.css` imported once at the app root.
- **Routing:** TanStack Router, file-based via the router Vite plugin. Routes: `/` (dashboard), plus root error boundary + not-found.
- **Server state:** TanStack Query wrapping the `hc` client. Query keys: `["me"]`, `["items"]`. Create/delete are mutations with optimistic updates + `items` invalidation on settle.
- **Client state:** Zustand store for UI-only state — theme (`"light" | "dark"`, persisted to `localStorage`), applied as `data-theme` on `<html>`.
- **Demo slice UI (dashboard):**
  - Signed-in user's email from `["me"]`.
  - Base UI form to **create** an item (title, category, value), validated with the shared `CreateItem` Zod schema.
  - TanStack **Table** listing items with a per-row **delete** action.
  - Recharts chart summarizing total `value` grouped by `category`.
  - Theme toggle driven by Zustand.

## Component: `packages/tokens` (design tokens)

- **Input:** JSON tokens in two tiers.
  - *Primitives:* raw scales — `color.blue.500`, spacing scale, radii, type scale, etc.
  - *Semantic:* intent tokens referencing primitives — `color.bg.default`, `color.bg.accent`, `color.text.default`, `color.text.muted`, `color.border.default`, etc.
- **Build:** Style Dictionary transforms JSON →
  - `tokens.css`: `:root { --… }` for the light theme + `[data-theme="dark"] { --… }` overrides (semantic tokens re-point to different primitives).
  - `tokens.ts`: typed constant references for use in TS where needed.
- **Rule:** `ui` and `web` reference `var(--…)` exclusively — never raw hex/px literals for tokenized values.

## Component: `packages/ui` (Base UI components)

- Thin wrappers over Base UI primitives (e.g. Button, Input, Field, Dialog for delete confirmation).
- Styled with CSS Modules consuming token custom properties.
- Exports typed React components consumed by `apps/web`.

## Component: `packages/config` (shared tooling)

- `tsconfig.base.json` extended by every package/app.
- Shared **oxlint** config and **oxfmt** config.
- Base Vite config helper reused by `web` (and tests where relevant).

## Tooling & Turborepo pipelines

- **Lint:** oxlint. **Format:** oxfmt. Root scripts + Turbo tasks; configs live in `packages/config`.
- **`turbo.json` tasks:**
  - `build` — dependency-ordered: `tokens` → `shared` → `ui` → apps.
  - `lint`, `fmt`, `typecheck`, `test`, `dev`.
- **Testing (Vitest):**
  - **API:** `@cloudflare/vitest-pool-workers` (real `workerd` + D1 binding). Covers Access middleware (verify path + dev bypass) and the full CRUD lifecycle.
  - **Web:** Vitest + Testing Library + jsdom. Covers the dashboard rendering items, the create form validation, and the delete flow (with a mocked `hc` client).

## Deploy & local development (Topology A)

**Deploy:**
- **API:** standalone Worker. `wrangler.toml` binds D1 + Access vars; `wrangler deploy` → `api.moonmarks.<domain>`. Migrations applied with `wrangler d1 migrations apply`.
- **Web:** built by Vite, deployed to **Cloudflare Pages** → `moonmarks.<domain>`.
- **Access:** one Cloudflare Access application scoped to the shared parent domain so the Access JWT/cookie is sent same-site to both origins. Web client uses `credentials: "include"`.

**Local dev:**
- `wrangler dev` runs the Worker (with `.dev.vars` setting `ACCESS_DEV_BYPASS=true`, `DEV_USER_EMAIL`).
- Vite dev server proxies `/api` → the local Worker.
- `turbo dev` runs both concurrently.

## Success criteria

1. `pnpm install && turbo build` succeeds from a clean clone.
2. `turbo dev` serves the web app; the dashboard loads, shows the dev-bypass user email, lists seeded items, renders the Recharts chart, and the theme toggle works.
3. Creating an item via the form adds a row (optimistic) and persists to D1; deleting removes it. Chart updates accordingly.
4. `turbo lint`, `turbo fmt --check` (or equivalent), `turbo typecheck`, and `turbo test` all pass.
5. API tests exercise both the JWT-verify path and the dev-bypass path, plus CRUD.
6. Web build output deploys to Pages; API deploys as a Worker; documented steps for creating the D1 DB, applying migrations, and configuring the Access app.

## Risks & notes

- **Base UI:** pinned to **1.6** (stable, post-1.0) — no pre-release API-churn concern.
- **React 19+:** stable; use the React 19 JSX transform and current APIs.
- **TypeScript 7 (native/Go compiler):** the native `tsc` is new and its ecosystem tooling is still maturing. Verify at plan time that oxlint, Vite, drizzle-kit, and `@cloudflare/vitest-pool-workers` type-check cleanly against TS 7; the plan pins the exact version and flags any tool that lags.
- **oxfmt maturity:** oxfmt is early; if a blocking gap appears at implementation time, note it and fall back is a plan-time decision (not assumed here).
- **Access AUD/team domain** are environment-specific; the scaffold reads them from config/secrets and documents where to obtain them — it does not hardcode a real tenant.
