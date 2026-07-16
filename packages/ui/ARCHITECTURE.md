# `@moonmarks/ui` — Architecture

A thin shared UI layer re-exporting Base UI primitives. Leaf template; see the
[root architecture](../../ARCHITECTURE.md) for system-wide concerns.

---

## 1. Purpose & Responsibility

Provide a single workspace entry point for shared UI primitives so the app imports
from `@moonmarks/ui` rather than reaching into `@base-ui/react` directly. Today it
is deliberately minimal — a seam for future shared components, not an abstraction
layer yet.

---

## 2. Public Interface

Exported from `src/index.ts` (package export `.` → `src/index.ts`, consumed as TS
source):

| Export | Source |
|--------|--------|
| `Button` | re-export of `@base-ui/react/button`'s `Button` |
| `Field` | re-export of `@base-ui/react/field`'s `Field` |

---

## 3. Dependencies

**Inbound:** `apps/web` (uses `Field` in `ItemForm`).

**Outbound:** `@base-ui/react` (dependency). `react` / `react-dom` are
**peerDependencies** (provided by the consuming app). `vite` is a devDependency
solely so the shared `react` tsconfig's `vite/client` types resolve under pnpm's
strict isolation.

---

## 4. Internal Structure

| File | Responsibility |
|------|----------------|
| `src/index.ts` | Barrel: re-exports `Button`, `Field` |
| `src/Button.tsx` | `Button = @base-ui/react/button` re-export |
| `src/Field.tsx` | `Field = @base-ui/react/field` re-export |

Ships as TypeScript source; no build step.

---

## 5. Data & Contracts

No data. The contract is the component API surface of the re-exported Base UI
primitives.

> Note: `Button` is currently exported but not yet consumed by the web app. It is a
> deliberate seam; remove it if it stays unused.

---

## 6. Testing

No unit tests in this package — the primitives are exercised through the web app's
component tests (e.g. `ItemForm`). This package therefore defines no `test` task.

---

## 7. Constraints & Invariants

- Keep `react` / `react-dom` as **peer** dependencies so a single React instance is
  used across the app (no duplicate-React hazards).
- `tsconfig` keeps `strict` + `verbatimModuleSyntax`.
- Keep the layer thin: add shared components here only when more than one consumer
  needs them.
