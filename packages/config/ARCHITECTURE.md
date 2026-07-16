# `@moonmarks/typescript-config` — Architecture

Shared TypeScript configuration consumed by every other unit. Leaf template; see
the [root architecture](../../ARCHITECTURE.md) for system-wide concerns.

> Directory is `packages/config`; the published package name is
> `@moonmarks/typescript-config`.

---

## 1. Purpose & Responsibility

Own the strict TypeScript baseline once, so every app and package inherits the same
compiler rules. Three configs cover the three runtime targets (isomorphic base,
browser/React, Cloudflare Workers).

---

## 2. Public Interface

Package `exports`:

| Specifier | File | For |
|-----------|------|-----|
| `./base.json` | `base.json` | Isomorphic strict baseline |
| `./react.json` | `react.json` | Browser/React (DOM libs, `react-jsx`, `vite/client`) |
| `./workers.json` | `workers.json` | Cloudflare Workers (`@cloudflare/workers-types/experimental`) |

Consumed via `"extends": "@moonmarks/typescript-config/<name>.json"`.

---

## 3. Dependencies

**Inbound:** every workspace unit (`shared`, `tokens`, `ui`, `api`, `web`) extends
one of these configs.

**Outbound:** none (config-only package).

---

## 4. Internal Structure

| File | Responsibility |
|------|----------------|
| `base.json` | The strict baseline (see below) |
| `react.json` | `extends base` + DOM libs, `jsx: react-jsx`, `types: [vite/client]` |
| `workers.json` | `extends base` + `types: [@cloudflare/workers-types/experimental]` |

```mermaid
graph TD
    base[base.json] --> react[react.json]
    base --> workers[workers.json]
    react -.extends.-> web[apps/web]
    workers -.extends.-> api[apps/api]
    base -.extends.-> shared[packages/shared]
    react -.extends.-> ui[packages/ui]
```

---

## 5. Data & Contracts (the strict baseline)

`base.json` sets, among others: `target/lib ES2022`, `module: Preserve`,
`moduleResolution: Bundler`, `isolatedModules`, **`verbatimModuleSyntax`**,
**`strict`**, `noUncheckedIndexedAccess`, `skipLibCheck`, `noEmit`. These are the
non-negotiable compiler invariants for the repo.

---

## 6. Testing

None — configuration is validated transitively by every consumer's `typecheck`.

---

## 7. Constraints & Invariants

- `strict` and `verbatimModuleSyntax` must remain on in `base.json`; every unit
  depends on them.
- Per-unit `tsconfig` files override only what their target genuinely needs
  (e.g. `include`, extra `types`) — the baseline stays here.
- This is shared root-level configuration: change it deliberately with awareness
  of all consumers, not to work around a single package's issue.
