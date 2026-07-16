# `@moonmarks/web` — Architecture

The React 19 single-page app, built with Vite and deployed to Cloudflare Pages.
Renders the `items` dashboard, talks to the API through the typed Hono RPC client,
and owns client-side theming. Leaf template; see the
[root architecture](../../ARCHITECTURE.md) for system-wide concerns.

---

## 1. Purpose & Responsibility

- Render the dashboard: identity header, item form, category bar chart, item table.
- Fetch and mutate `items` via TanStack Query with optimistic updates.
- Apply theming through a `data-theme` attribute driven by a persisted store.
- Stay end-to-end type-safe against the API via the imported `AppType`.

---

## 2. Public Interface

This is a deployed application, not a library — it has no package `exports`. Its
"interface" is the browser bundle plus its build-time contract:

| Surface | Contract |
|---------|----------|
| `VITE_API_URL` (build env) | API base URL in production; defaults to `/` (same-origin) in dev |
| `/api/*` (dev) | Vite proxies to `http://localhost:8787` (wrangler dev) |
| `deploy` script | `wrangler pages deploy dist --project-name moonmarks` |

---

## 3. Dependencies

**Inbound:** none (leaf application).

**Outbound (workspace):** `@moonmarks/api` (`./client` → `AppType`, `makeClient`),
`@moonmarks/shared` (`Item` / `CreateItem`), `@moonmarks/tokens` (themed CSS + typed
vars), `@moonmarks/ui` (`Button`, `Field`).

**Outbound (external):** React 19, `@tanstack/react-router` (+ router-plugin),
`@tanstack/react-query`, `@tanstack/react-table`, `zustand`, `recharts`,
`@base-ui/react`. Build/test: Vite 8, `@vitejs/plugin-react`, `lightningcss`,
Vitest + Testing Library + happy-dom, wrangler.

---

## 4. Internal Structure

| File / dir | Responsibility |
|------------|----------------|
| `src/main.tsx` | Bootstrap: `QueryClientProvider` + `RouterProvider`, imports global CSS |
| `src/router.tsx` | `createRouter` over the generated route tree; typed `Register` |
| `src/routes/__root.tsx` | Root route: `<Outlet/>` + dev-only devtools, 404 component |
| `src/routes/index.tsx` | `Dashboard` — composes header, form, chart, table |
| `src/routeTree.gen.ts` | **Generated** by the TanStack Router plugin (not committed) |
| `src/api.ts` | Builds the typed `client` from `makeClient(baseUrl, credentials:'include')` |
| `src/queries/items.ts` | `useMe` / `useItems` / `useCreateItem` / `useDeleteItem` + `itemKeys` |
| `src/stores/theme.ts` | Zustand persisted theme store (the theme-changer) |
| `src/components/*` | `ItemForm`, `ItemsTable`, `CategoryChart`, `ThemeToggle` |
| `src/styles/*` | `app.css` (global, imports tokens), `chart.css` (chart sizing) |
| `vite.config.ts` | Router plugin, lightningcss transformer + CSS Modules, dev `/api` proxy |
| `vitest.config.ts` | happy-dom, globals, Testing Library setup |
| `test/setup.ts` | jest-dom matchers |

### Data flow

```mermaid
graph TD
    q[queries/items.ts<br/>TanStack Query hooks] --> c[api.ts client]
    c -->|typed hc AppType| api[API Worker]
    dash[routes/index.tsx Dashboard] --> q
    dash --> chart[CategoryChart]
    dash --> table[ItemsTable]
    dash --> form[ItemForm]
    form --> q
```

---

## 5. Theming

The theme store (`stores/theme.ts`) holds a `preference` of `'light' | 'dark' |
'system'` persisted to `localStorage` (`moonmarks-theme`):

- `'system'` → **removes** `data-theme` from `<html>` so the token CSS's
  `prefers-color-scheme` default applies (no JS needed).
- explicit `'light'`/`'dark'` → **sets** `data-theme`, which the token CSS treats as
  an override that beats the OS preference.
- `toggle()` flips the *effective* theme into an explicit override.

The store is the only writer of `data-theme`; all visual change comes from the
token CSS variables (see [tokens](../../packages/tokens/ARCHITECTURE.md)).

---

## 6. Client-side contracts

- **Query keys** (`itemKeys`): `all = ['items']`, `me = ['me']`.
- **Optimistic mutations:** `onMutate` cancels in-flight queries, snapshots the
  `['items']` cache, and writes the optimistic change; `onError` restores the
  snapshot; `onSettled` invalidates `['items']`.
- **Response types** are inferred from the typed `hc` client (no `as` casts) — a
  mismatch with the API's `AppType` is a compile error.
- The client always sends `credentials: 'include'` (Access cookie / JWT).

---

## 7. Testing

- Runner: Vitest with **happy-dom** + Testing Library; `include: src/**/*.{test,spec}`.
- Query hooks are mocked at the module boundary; components render inside a
  `QueryClientProvider`.
- Suites: `ItemForm`, `ItemsTable`, `routes/index` (dashboard), `stores/theme`.

---

## 8. Constraints & Invariants

- Response types come from the typed `hc` client — do not reinstate `as Item[]`
  casts. Route/param/shape drift must surface as a typecheck failure.
- CSS Modules config lives under `css.lightningcss.cssModules` (the top-level
  `css.modules` key is a silent no-op with the lightningcss transformer);
  `dashedIdents:false` so global token vars are not rehashed.
- The router plugin must run **before** `@vitejs/plugin-react` in `vite.config.ts`.
- Only `stores/theme.ts` writes `data-theme`. `tsconfig` keeps `strict` +
  `verbatimModuleSyntax`; web carries no Workers types (RPC types are erased).
