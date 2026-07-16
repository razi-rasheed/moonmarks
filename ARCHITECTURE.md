# moonmarks — Architecture

System-level architecture for the moonmarks monorepo. This document uses a
[C4](https://c4model.com/)-informed structure (context → containers → components)
plus [arc42](https://arc42.org/) cross-cutting sections. Each workspace unit has
its own `ARCHITECTURE.md` following a shared leaf template; this document is the
entry point and single source of truth for system-wide concerns.

> This documentation is tool-agnostic: plain Markdown + Mermaid, no proprietary
> notation. It describes the code as it exists on the default branch.

---

## 1. Purpose & Scope

moonmarks is a production-grade **Turborepo + pnpm monorepo scaffold** plus one
end-to-end **`items` CRUD vertical slice** running on the Cloudflare edge. It
demonstrates a fully typed path from database row to rendered chart:

- A **Hono** API on **Cloudflare Workers**, backed by **D1** (SQLite at the edge)
  via **Drizzle ORM**, guarded by **Cloudflare Access** (JWT).
- A **React 19 + Vite** single-page app deployed to **Cloudflare Pages**.
- End-to-end type safety via **Hono RPC** — the web app imports the API's route
  types, so a route signature change is a compile error in the client.
- CSS-driven **design tokens** compiled once, consumed by both runtime CSS and typed TS.

---

## 2. System Context (C4 Level 1)

```mermaid
graph LR
    user([Browser user])
    access[Cloudflare Access<br/>Zero Trust IdP]
    jwks[Access JWKS endpoint<br/>/cdn-cgi/access/certs]

    subgraph moonmarks
        web[Web SPA<br/>Cloudflare Pages]
        api[API<br/>Cloudflare Worker]
        d1[(D1 database<br/>SQLite)]
    end

    user -->|HTTPS| access
    access -->|signed JWT| web
    web -->|fetch /api/*, credentials| api
    api -->|verify JWT signature| jwks
    api -->|SQL| d1
```

**External dependencies:** Cloudflare Access issues the identity JWT (header
`Cf-Access-Jwt-Assertion`); the API verifies it against Access's remote JWKS.
There is no other third-party runtime dependency.

---

## 3. Container View (C4 Level 2)

| Container | Tech | Runtime | Responsibility |
|-----------|------|---------|----------------|
| **Web SPA** (`apps/web`) | React 19, Vite 8, TanStack Router/Query/Table, Zustand, Recharts, Base UI | Cloudflare Pages (static) | UI, data fetching, optimistic mutations, theming |
| **API** (`apps/api`) | Hono 4, Drizzle ORM, jose | Cloudflare Workers | Auth enforcement, CRUD routes, RPC type surface |
| **D1** | SQLite | Cloudflare D1 | Persistence for `items` |

Shared libraries (not deployed independently — bundled into the containers above):

| Package | Role |
|---------|------|
| `packages/shared` | Zod schemas + inferred `Item` / `CreateItem` types (the data contract) |
| `packages/tokens` | Design tokens → themed CSS + typed TS references |
| `packages/ui` | Thin Base UI re-exports (`Button`, `Field`) |
| `packages/config` | Shared TypeScript configs (`base` / `react` / `workers`) |

Each unit's `ARCHITECTURE.md`:
[api](apps/api/ARCHITECTURE.md) ·
[web](apps/web/ARCHITECTURE.md) ·
[shared](packages/shared/ARCHITECTURE.md) ·
[tokens](packages/tokens/ARCHITECTURE.md) ·
[ui](packages/ui/ARCHITECTURE.md) ·
[config](packages/config/ARCHITECTURE.md)

---

## 4. Runtime View

### 4.1 Authenticated request (production)

```mermaid
sequenceDiagram
    participant W as Web (Pages)
    participant A as API Worker
    participant J as Access JWKS
    participant D as D1

    W->>A: OPTIONS /api/items (preflight, Origin)
    A-->>W: 204 + Access-Control-Allow-Origin: <WEB_ORIGIN>, Allow-Credentials: true
    W->>A: GET /api/items (Cf-Access-Jwt-Assertion, credentials)
    A->>J: fetch signing keys (cached per isolate)
    J-->>A: JWKS
    A->>A: jwtVerify(iss, aud, RS256) → identity {email, sub}
    A->>D: SELECT * FROM items
    D-->>A: rows
    A-->>W: 200 [Item, ...]
```

**CORS ordering is load-bearing:** `cors()` is registered on `/api/*` *before*
`accessMiddleware`, so the credentialed preflight `OPTIONS` is answered (204) with
the exact web origin before the Access guard runs. `GET/POST/DELETE` still fall
through to the guard unchanged.

### 4.2 Optimistic create/delete (client)

The web app uses TanStack Query optimistic updates: `onMutate` snapshots the
`['items']` cache and writes the optimistic row/removal; `onError` rolls back from
the snapshot; `onSettled` invalidates to reconcile with the server. See
[web architecture §4](apps/web/ARCHITECTURE.md).

### 4.3 Local development

`vite` proxies `/api → http://localhost:8787` (wrangler dev), so the browser talks
**same-origin** in dev — CORS is exercised only in the cross-origin production
topology. Auth is short-circuited by the dev bypass (see §6.2).

---

## 5. Deployment View (Topology A — separate Worker + Pages)

```mermaid
graph TB
    subgraph "Cloudflare account"
        pages[Pages: moonmarks<br/>web/dist]
        worker[Worker: moonmarks-api]
        d1[(D1: moonmarks)]
        acc[Access application<br/>scoped to *.moonmarks.example]
    end
    pages -. VITE_API_URL .-> worker
    worker --> d1
    acc -. AUD + team domain .-> worker
```

Web and API deploy as **separate origins** under one parent domain, both fronted
by a single Access application. The web build receives the API URL via
`VITE_API_URL`; the API's `WEB_ORIGIN` var must match the deployed Pages origin.
Full runbook: [`README.md`](README.md).

---

## 6. Cross-Cutting Concepts

### 6.1 End-to-end types via Hono RPC

The contract flows in two layers:

1. **Data shapes** — `packages/shared` defines `ItemSchema` / `CreateItemSchema`
   (Zod) once; both API and web import the inferred `Item` / `CreateItem` types.
2. **Route surface** — `apps/api` exports `AppType` (the type of the chained Hono
   route builder). `apps/web` imports it *type-only* through the package's
   `./client` export and builds a typed `hc` client, so route paths, params, and
   response bodies are checked at compile time.

The `./client` export deliberately splits `types → dist/client.d.ts` (declaration
only) from `default → src/client.ts`. Web consumes the emitted `.d.ts`, so it never
compiles the Worker handler bodies (which reference the ambient `D1Database`
global) and needs no `@cloudflare/workers-types`. `turbo typecheck` depends on
`^build`, guaranteeing the `.d.ts` exists first. See
[api architecture §6](apps/api/ARCHITECTURE.md).

### 6.2 Security model

- **Every `/api/*` route is behind `accessMiddleware`.** Identity is derived
  **only** from a signature-verified JWT — never from an unverified token.
- `jwtVerify` pins **issuer** (`ACCESS_TEAM_DOMAIN`), **audience** (`ACCESS_AUD`),
  and **`algorithms: ['RS256']`** (prevents algorithm-confusion).
- The JWT is read from the `Cf-Access-Jwt-Assertion` header.
- **Dev bypass** engages *only* on the exact string `ACCESS_DEV_BYPASS === 'true'`
  (any other value — `"TRUE"`, `"1"`, unset — falls through to real verification).
  Committed `wrangler.jsonc` keeps it `"false"`; `"true"` lives only in the
  git-ignored `.dev.vars`.
- Secrets are never committed. Non-secret config (team domain, AUD tag, web
  origin) lives in wrangler `vars`; real secrets go via `wrangler secret put`.
- **CORS never uses `*`** — the client sends `credentials: 'include'`, which forbids
  the wildcard; the exact `WEB_ORIGIN` is echoed instead.

### 6.3 Error model

All error responses share one envelope: **`{ error: { code, message } }`**, emitted
by a single Hono `onError` handler. `ApiError` (extends `HTTPException`) carries a
machine code alongside the HTTP status. See
[api architecture §5](apps/api/ARCHITECTURE.md).

### 6.4 Theming (CSS-driven, OS-default, override-capable)

Theming is CSS-first, requiring no JS on the default path:
- `theme-light.css` emits variables under `:root`.
- `theme-dark.css` emits the *same* variables under **both** `[data-theme="dark"]`
  (explicit override always wins) **and** `@media (prefers-color-scheme: dark)
  :root:not([data-theme="light"])` (OS default when no explicit choice).
- The Zustand theme store only sets/removes the `data-theme` attribute on `<html>`;
  the cascade does the rest. See [tokens](packages/tokens/ARCHITECTURE.md) and
  [web §5](apps/web/ARCHITECTURE.md).

### 6.5 Build orchestration (Turborepo)

```mermaid
graph LR
    topo[topo] --> typecheck
    build[build] --> typecheck
    build --> test
```

- `build` depends on `^build` (upstream packages build first); outputs `dist/**`
  and `.wrangler/**` are cached.
- `typecheck` depends on `topo` + `^build` (so generated `.d.ts` / token outputs
  exist before typechecking).
- `test` depends on `^build`. `dev` is `persistent`, non-cached, interruptible.

> **Caution — cascade-kill:** `turbo run <task>` kills sibling tasks the moment one
> fails, printing a bare "Command failed" for the killed ones (they never ran). When
> diagnosing a failure, re-run the single failing package in isolation rather than
> trusting the aggregate output.

### 6.6 Dependency management (pnpm 11)

- **Catalog** (`pnpm-workspace.yaml`) is the single source of shared versions;
  packages reference `"catalog:"`. Workspace packages reference each other with
  `workspace:*`.
- **`.npmrc`** holds *only* registry/auth; all other pnpm config lives in
  `pnpm-workspace.yaml`.
- **`allowBuilds`** explicitly opts specific dependencies into postinstall scripts
  (blocked by default). Do not broaden without review.
- **`minimumReleaseAge`** (supply-chain delay) is in force; specific pins are listed
  under `minimumReleaseAgeExclude`. Do not weaken these policies.

### 6.7 Testing strategy

| Unit | Runner | Environment |
|------|--------|-------------|
| shared | Vitest | node |
| tokens | Vitest | node (asserts generated CSS/TS) |
| api | Vitest | `@cloudflare/vitest-pool-workers` (miniflare + real D1 migrations) |
| web | Vitest | happy-dom + Testing Library |

Root `vitest.config.ts` aggregates all four via `projects`; `pnpm test` runs the
whole repo through Turbo.

---

## 7. Architecture Decisions (summary)

| # | Decision | Rationale |
|---|----------|-----------|
| 1 | Cloudflare edge stack (Workers + D1 + Pages + Access) | Single-vendor edge; managed auth; SQLite-at-edge |
| 2 | Hono RPC for the type boundary | Zero-codegen end-to-end types; route changes are client compile errors |
| 3 | Declaration-only `./client` export | Web avoids compiling Worker handler bodies / Workers globals |
| 4 | Zod schemas as the single data contract | One definition drives validation *and* TS types on both sides |
| 5 | CSS-driven theming, `data-theme` override | Correct default with no JS; explicit override still possible |
| 6 | Topology A (separate Worker + Pages) | Independent scaling/deploy; forces an explicit CORS contract |
| 7 | pnpm catalog + Turbo pipelines | One version source; correct, cached, ordered builds |

---

## 8. Global Constraints & Invariants

These bind every unit; unit docs restate the ones they touch.

- Node **≥ 22**, pnpm **11**. Every `tsconfig` keeps `strict` +
  `verbatimModuleSyntax` (inherited from `packages/config/base.json`).
- D1 binding name is **`DB`** everywhere (schema, wrangler, tests).
- Uniform error envelope **`{ error: { code, message } }`**.
- Dev bypass fires **only** on strict `ACCESS_DEV_BYPASS === 'true'`; committed
  config keeps `"false"`. `jwtVerify` always pins issuer + audience + RS256.
- CORS origin is the exact `WEB_ORIGIN`, never `*`.
- Do not weaken pnpm supply-chain policies (`minimumReleaseAge`, `allowBuilds`).
- Shared root config (`turbo.json`, `pnpm-workspace.yaml`, root `tsconfig`,
  root `biome.json`) is edited deliberately at the repo level, not per-package.

---

## 9. Glossary

| Term | Meaning |
|------|---------|
| **AppType** | The TypeScript type of the chained Hono route builder; the RPC contract |
| **hc** | Hono's typed client factory, parameterized by `AppType` |
| **AUD** | Access Application Audience tag; the JWT `aud` claim the API pins |
| **D1** | Cloudflare's SQLite database service; binding name `DB` |
| **Access** | Cloudflare Zero Trust identity layer issuing the request JWT |
| **Catalog** | pnpm's centralized shared-version map in `pnpm-workspace.yaml` |
| **Topology A** | Web (Pages) and API (Worker) as separate origins under one domain |
| **DTCG** | Design Tokens Community Group format (`$value`/`$type`) used by the tokens |
```
