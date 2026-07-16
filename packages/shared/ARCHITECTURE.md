# `@moonmarks/shared` — Architecture

The data contract for the whole system: Zod schemas and the TypeScript types
inferred from them. Leaf template; see the
[root architecture](../../ARCHITECTURE.md) for system-wide concerns.

---

## 1. Purpose & Responsibility

Define the `items` data shapes **once** so validation and static types stay in
lockstep across the API (request validation) and the web app (typed cache/props).
This is the source of truth that prevents client and server from drifting apart.

---

## 2. Public Interface

Exported from `src/index.ts` (package export `.` → `src/index.ts`, consumed as TS
source):

| Export | Kind | Shape |
|--------|------|-------|
| `CreateItemSchema` | Zod schema | `{ title: string(1–120), category: string(1–60), value: int ≥ 0 }` |
| `ItemSchema` | Zod schema | `CreateItemSchema` + `{ id: string, createdAt: int }` |
| `CreateItem` | type | `z.infer<typeof CreateItemSchema>` |
| `Item` | type | `z.infer<typeof ItemSchema>` |

---

## 3. Dependencies

**Inbound:** `apps/api` (validates POST bodies with `CreateItemSchema`; types with
`Item`), `apps/web` (types cache entries and form input).

**Outbound:** `zod` (catalog). No other runtime dependency.

---

## 4. Internal Structure

| File | Responsibility |
|------|----------------|
| `src/index.ts` | The schemas + inferred types (the entire public surface) |
| `src/index.test.ts` | Boundary tests for the validation rules |

Ships as TypeScript source (no build step); consumers compile it in their own
graph.

---

## 5. Data & Contracts

The validation bounds are part of the contract and are enforced identically
wherever `CreateItemSchema` runs:

- `title`: non-empty, ≤ 120 chars
- `category`: non-empty, ≤ 60 chars
- `value`: integer, ≥ 0

`Item` adds server-assigned `id` (string) and `createdAt` (epoch-ms integer).

---

## 6. Testing

Vitest (node). `src/index.test.ts` asserts the boundaries: over-length `title`
(121) and `category` (61) rejected, empty `category` rejected, negative `value`
rejected, `value: 0` accepted.

---

## 7. Constraints & Invariants

- This package is the **single** definition of the `items` contract — neither app
  redefines these shapes.
- Changing a bound here changes behavior on both sides simultaneously; treat it as
  a contract change.
- `tsconfig` keeps `strict` + `verbatimModuleSyntax`.
