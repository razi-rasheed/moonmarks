# moonmarks Monorepo Scaffold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a production-grade Turborepo monorepo wiring the full stack (Hono Worker + D1 + Cloudflare Access API, React/Vite/Pages web) and prove it end-to-end with a full-CRUD `items` vertical slice.

**Architecture:** pnpm workspaces + Turborepo. `apps/api` is a standalone Hono Cloudflare Worker exporting its `AppType`; `apps/web` is a React app that consumes that type through the Hono `hc` RPC client and deploys to Cloudflare Pages. Shared `packages/*` hold Zod domain schemas (`shared`), Style-Dictionary design tokens (`tokens`), Base UI components (`ui`), and shared TS config (`config`). Cloudflare Access protects both origins via one Access app on a shared parent domain; the API verifies the Access JWT and supports a local dev bypass.

**Tech Stack:** Hono 4.12 · Cloudflare Workers/Wrangler 4 · D1 · Drizzle ORM 0.45 · jose 6 · React 19.2 · Vite 8 · TanStack Router 1.170 / Query 5.101 / Table 8.21 · Zustand 5 · Base UI 1.6 (`@base-ui/react`) · Recharts 3.9 · Style Dictionary 5 · Lightning CSS · Biome 2.5 · TypeScript 7 · Vitest 4 + `@cloudflare/vitest-pool-workers` 0.18 · Turborepo 2.10 · pnpm 11.

## Global Constraints

These apply to **every** task. Values are copied verbatim from research and are pinned deliberately; verify each on first install and adjust the patch level if the registry has moved, but do not change majors without flagging.

- **Package manager:** pnpm `11.13.1` (root `packageManager` field + corepack). Node `>=22` (Style Dictionary 5 and Vite 8 both require it).
- **Workspace scope:** `@moonmarks/*`. Internal deps referenced as `workspace:*`.
- **TypeScript:** `7.0.2` — the stable native (Go) compiler; the binary is still `tsc`. Do **not** use `@typescript/native-preview`/`tsgo` (superseded). `tsc --noEmit` for all `typecheck` tasks.
- **Every tsconfig must set** `"strict": true` and `"verbatimModuleSyntax": true` — Hono RPC inference silently breaks without `strict`, and type-only imports (`import type`) keep server code out of the client bundle.
- **Hono must be the exact same version (`4.12.30`) in `apps/api` and `apps/web`** or RPC `AppType` inference breaks with cryptic errors. Use the pnpm catalog to enforce this.
- **turbo.json top-level key is `tasks`** (never `pipeline`), schema `https://turborepo.dev/schema.json`.
- **Wrangler config is `wrangler.jsonc`** (recommended over `.toml`). Use `compatibility_date` `"2026-07-01"` and `compatibility_flags: ["nodejs_compat"]`.
- **Domain type contract (single source of truth in `@moonmarks/shared`):**
  - `Item = { id: string; title: string; category: string; value: number; createdAt: number }` (`createdAt` is epoch **milliseconds**, a plain number over the wire).
  - `CreateItem = { title: string; category: string; value: number }` (`title` 1–120 chars, `category` 1–60 chars, `value` integer ≥ 0).
- **D1 binding name is `DB`** everywhere (wrangler config key, `Bindings` type, tests).
- **API routes** (all under `/api`): `GET /api/me`, `GET /api/health`, `GET /api/items`, `POST /api/items`, `DELETE /api/items/:id`.
- **Uniform API error shape:** `{ error: { code: string; message: string } }`.
- **Secrets** live in `.dev.vars` (gitignored) locally and `wrangler secret put` in prod — never in `vars`.
- **Biome** does both lint and format. `biome check` = lint + format + organize-imports. Schema URL pinned to the exact version (`https://biomejs.dev/schemas/2.5.4/schema.json`). Ignore generated files (`*.gen.ts`, `dist`, `.wrangler`, token output).

---

## File Structure

```
moonmarks/
├─ package.json                      # root, private, turbo scripts
├─ pnpm-workspace.yaml               # workspaces + catalog + allowBuilds
├─ turbo.json                        # tasks: build/dev/lint/fmt/typecheck/test/topo
├─ biome.json                        # root lint+format config
├─ .npmrc                            # registry only
├─ .gitignore
├─ tsconfig.json                     # editor-convenience root
├─ apps/
│  ├─ api/                           # @moonmarks/api — Hono Worker
│  │  ├─ package.json
│  │  ├─ tsconfig.json
│  │  ├─ biome.json                  # extends "//"
│  │  ├─ wrangler.jsonc
│  │  ├─ drizzle.config.ts
│  │  ├─ vitest.config.ts
│  │  ├─ .dev.vars.example
│  │  ├─ drizzle/                     # generated SQL migrations
│  │  ├─ scripts/seed.sql
│  │  ├─ test/
│  │  │  ├─ apply-migrations.ts
│  │  │  ├─ env.d.ts
│  │  │  ├─ access.test.ts
│  │  │  └─ items.test.ts
│  │  └─ src/
│  │     ├─ index.ts                  # Hono app + routes + AppType export
│  │     ├─ client.ts                 # hc factory + type export
│  │     ├─ access.ts                 # CF Access middleware
│  │     ├─ errors.ts                 # error shape + onError
│  │     └─ db/schema.ts              # Drizzle items table
│  └─ web/                           # @moonmarks/web — React → CF Pages
│     ├─ package.json
│     ├─ tsconfig.json
│     ├─ biome.json
│     ├─ index.html
│     ├─ vite.config.ts
│     ├─ vitest.config.ts
│     ├─ test/setup.ts
│     └─ src/
│        ├─ main.tsx
│        ├─ router.tsx
│        ├─ api.ts                    # typed hc client instance
│        ├─ routes/__root.tsx
│        ├─ routes/index.tsx
│        ├─ queries/items.ts          # useItems/useCreateItem/useDeleteItem/useMe
│        ├─ stores/theme.ts           # Zustand persisted theme
│        ├─ components/ItemForm.tsx
│        ├─ components/ItemsTable.tsx
│        ├─ components/CategoryChart.tsx
│        ├─ components/ThemeToggle.tsx
│        └─ styles/app.css
├─ packages/
│  ├─ config/                        # @moonmarks/typescript-config
│  │  ├─ package.json
│  │  ├─ base.json
│  │  ├─ workers.json
│  │  └─ react.json
│  ├─ shared/                        # @moonmarks/shared — Zod schemas
│  │  ├─ package.json
│  │  ├─ tsconfig.json
│  │  ├─ vitest.config.ts
│  │  └─ src/index.ts
│  ├─ tokens/                        # @moonmarks/tokens — Style Dictionary
│  │  ├─ package.json
│  │  ├─ build.js
│  │  ├─ vitest.config.ts
│  │  ├─ tokens/primitives/*.json
│  │  ├─ tokens/semantic/{light,dark}/*.json
│  │  ├─ test/build.test.ts
│  │  └─ dist/                        # generated: theme-*.css, tokens.ts (gitignored)
│  └─ ui/                            # @moonmarks/ui — Base UI wrappers
│     ├─ package.json
│     ├─ tsconfig.json
│     └─ src/{Button.tsx,Field.tsx,index.ts}
└─ docs/superpowers/…
```

---

### Task 1: Monorepo foundation (workspaces, Turborepo, Biome, TS config)

Establishes the empty but installable monorepo shell. Deliverable: `pnpm install` succeeds and `pnpm biome check .` runs cleanly on an empty tree.

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `biome.json`, `.npmrc`, `.gitignore`, `tsconfig.json`
- Create: `packages/config/package.json`, `packages/config/base.json`, `packages/config/workers.json`, `packages/config/react.json`

**Interfaces:**
- Produces: pnpm catalog entries (`hono: 4.12.30`, `zod: 4.4.3`, react/react-dom `19.2.7`), the `@moonmarks/typescript-config` package exporting `./base.json`, `./workers.json`, `./react.json`, and the Turbo task graph (`build`, `dev`, `lint`, `fmt`, `typecheck`, `test`, `topo`). Every later task consumes these.

- [ ] **Step 1: Create `pnpm-workspace.yaml`**

```yaml
packages:
  - "apps/*"
  - "packages/*"

# Single source of truth for shared dep versions (referenced as "catalog:")
catalog:
  hono: 4.12.30
  "@hono/zod-validator": 0.9.0
  zod: 4.4.3
  typescript: 7.0.2
  react: 19.2.7
  react-dom: 19.2.7
  "@types/react": 19.2.7
  "@types/react-dom": 19.2.7
  vite: 8.1.5
  "@vitejs/plugin-react": 6.0.3
  vitest: 4.1.10

# pnpm 11: build-script approval lives HERE (replaced onlyBuiltDependencies).
# Dependency postinstall scripts are blocked by default; opt these in.
allowBuilds:
  esbuild: true
  workerd: true
  "@biomejs/biome": true
  lightningcss: true
```

- [ ] **Step 2: Create root `package.json`**

```json
{
  "name": "@moonmarks/root",
  "private": true,
  "packageManager": "pnpm@11.13.1",
  "engines": { "node": ">=22" },
  "scripts": {
    "build": "turbo run build",
    "dev": "turbo run dev",
    "lint": "turbo run lint",
    "fmt": "turbo run fmt",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test"
  },
  "devDependencies": {
    "turbo": "2.10.5",
    "typescript": "7.0.2",
    "@biomejs/biome": "2.5.4"
  }
}
```

- [ ] **Step 3: Create `turbo.json`**

```json
{
  "$schema": "https://turborepo.dev/schema.json",
  "ui": "tui",
  "globalDependencies": ["**/.dev.vars", "tsconfig.json"],
  "globalEnv": ["NODE_ENV"],
  "tasks": {
    "topo": { "dependsOn": ["^topo"] },
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".wrangler/**", "!.wrangler/tmp/**"]
    },
    "typecheck": { "dependsOn": ["topo", "^build"] },
    "lint": {},
    "fmt": { "cache": false },
    "test": { "dependsOn": ["^build"] },
    "dev": { "cache": false, "persistent": true, "interruptible": true }
  }
}
```

Note: `typecheck` depends on both `topo` (topological order for build-less packages) and `^build` (so the `tokens` package's generated `dist/` exists before `web` type-checks its token imports).

- [ ] **Step 4: Create `biome.json`**

```json
{
  "$schema": "https://biomejs.dev/schemas/2.5.4/schema.json",
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true },
  "files": {
    "includes": ["**", "!**/dist", "!**/.wrangler", "!**/*.gen.ts", "!**/drizzle/**"]
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "linter": { "enabled": true, "rules": { "recommended": true } },
  "assist": { "enabled": true, "actions": { "source": { "organizeImports": "on" } } },
  "javascript": { "formatter": { "quoteStyle": "single", "semicolons": "always" } }
}
```

- [ ] **Step 5: Create `.npmrc`, `.gitignore`, root `tsconfig.json`**

`.npmrc`:
```ini
# pnpm 11: ONLY auth + registry belong here. Everything else → pnpm-workspace.yaml
registry=https://registry.npmjs.org/
```

`.gitignore`:
```gitignore
node_modules/
dist/
.turbo/
.wrangler/
.dev.vars
*.local
coverage/
packages/tokens/dist/
apps/web/src/routeTree.gen.ts
.DS_Store
```

`tsconfig.json` (editor convenience only):
```json
{ "files": [], "references": [] }
```

- [ ] **Step 6: Create the shared TS config package**

`packages/config/package.json`:
```json
{
  "name": "@moonmarks/typescript-config",
  "version": "0.0.0",
  "private": true,
  "exports": {
    "./base.json": "./base.json",
    "./workers.json": "./workers.json",
    "./react.json": "./react.json"
  }
}
```

`packages/config/base.json`:
```json
{
  "$schema": "https://json.schemastore.org/tsconfig",
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "Preserve",
    "moduleResolution": "Bundler",
    "moduleDetection": "force",
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true
  }
}
```

`packages/config/workers.json`:
```json
{
  "extends": "./base.json",
  "compilerOptions": {
    "types": ["@cloudflare/workers-types/experimental"]
  }
}
```

`packages/config/react.json`:
```json
{
  "extends": "./base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["vite/client"]
  }
}
```

- [ ] **Step 7: Install and verify**

Run:
```bash
corepack enable
pnpm install
pnpm biome check .
```
Expected: `pnpm install` completes (creates `pnpm-lock.yaml`); `biome check .` exits 0 with "Checked N files" and no errors (empty tree). If corepack prompts to install pnpm 11.13.1, accept.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "chore: monorepo foundation (pnpm workspaces, turbo, biome, ts config)"
```

---

### Task 2: `@moonmarks/shared` — domain Zod schemas

The single source of truth for `Item`/`CreateItem`, validated on the API and reused by web forms. First real TDD task.

**Files:**
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`, `packages/shared/src/index.ts`
- Test: `packages/shared/src/index.test.ts`

**Interfaces:**
- Produces: `CreateItemSchema` (Zod), `ItemSchema` (Zod), and inferred types `CreateItem`, `Item`. Consumed by Task 5 (API validation), Task 3 (DB row typing reference), Task 9 (web form validation).

- [ ] **Step 1: Create the package manifest and config**

`packages/shared/package.json`:
```json
{
  "name": "@moonmarks/shared",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "lint": "biome check .",
    "fmt": "biome format --write .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": { "zod": "catalog:" },
  "devDependencies": {
    "@moonmarks/typescript-config": "workspace:*",
    "typescript": "catalog:",
    "vitest": "catalog:"
  }
}
```

`packages/shared/tsconfig.json`:
```json
{ "extends": "@moonmarks/typescript-config/base.json", "include": ["src"] }
```

`packages/shared/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
```

`packages/shared/biome.json`:
```json
{ "$schema": "https://biomejs.dev/schemas/2.5.4/schema.json", "extends": "//" }
```

Run `pnpm install` to link the new workspace package.

- [ ] **Step 2: Write the failing test**

`packages/shared/src/index.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { CreateItemSchema, ItemSchema } from './index';

describe('CreateItemSchema', () => {
  it('accepts a valid item', () => {
    const parsed = CreateItemSchema.parse({ title: 'Moon', category: 'space', value: 5 });
    expect(parsed).toEqual({ title: 'Moon', category: 'space', value: 5 });
  });

  it('rejects an empty title', () => {
    const r = CreateItemSchema.safeParse({ title: '', category: 'space', value: 5 });
    expect(r.success).toBe(false);
  });

  it('rejects a negative value', () => {
    const r = CreateItemSchema.safeParse({ title: 'Moon', category: 'space', value: -1 });
    expect(r.success).toBe(false);
  });

  it('rejects a non-integer value', () => {
    const r = CreateItemSchema.safeParse({ title: 'Moon', category: 'space', value: 1.5 });
    expect(r.success).toBe(false);
  });
});

describe('ItemSchema', () => {
  it('accepts a full item row', () => {
    const row = { id: 'abc', title: 'Moon', category: 'space', value: 5, createdAt: 1700000000000 };
    expect(ItemSchema.parse(row)).toEqual(row);
  });
});
```

- [ ] **Step 2b: Run the test to verify it fails**

Run: `pnpm --filter @moonmarks/shared test`
Expected: FAIL — cannot resolve `./index` / `CreateItemSchema is not exported`.

- [ ] **Step 3: Write the minimal implementation**

`packages/shared/src/index.ts`:
```ts
import * as z from 'zod';

export const CreateItemSchema = z.object({
  title: z.string().min(1).max(120),
  category: z.string().min(1).max(60),
  value: z.number().int().min(0),
});

export const ItemSchema = CreateItemSchema.extend({
  id: z.string(),
  createdAt: z.number().int(),
});

export type CreateItem = z.infer<typeof CreateItemSchema>;
export type Item = z.infer<typeof ItemSchema>;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @moonmarks/shared test`
Expected: PASS — 5 tests green.

- [ ] **Step 5: Typecheck, lint, commit**

```bash
pnpm --filter @moonmarks/shared typecheck
pnpm --filter @moonmarks/shared lint
git add -A
git commit -m "feat(shared): Item/CreateItem Zod schemas + inferred types"
```
Expected: typecheck and lint exit 0.

---

### Task 3: `@moonmarks/tokens` — Style Dictionary pipeline

Two-tier JSON tokens → `theme-light.css` (`:root`) + `theme-dark.css` (`[data-theme="dark"]`) + `tokens.ts`. Deliverable verified by a test that runs the build and asserts on generated output.

**Files:**
- Create: `packages/tokens/package.json`, `packages/tokens/build.js`, `packages/tokens/biome.json`, `packages/tokens/vitest.config.ts`
- Create: `packages/tokens/tokens/primitives/color.json`, `.../primitives/size.json`, `.../semantic/light/color.json`, `.../semantic/dark/color.json`
- Test: `packages/tokens/test/build.test.ts`

**Interfaces:**
- Produces: package exports `./tokens.css` → `dist/theme-light.css` re-export bundle, `./dark.css` → `dist/theme-dark.css`, and `.` → `dist/tokens.ts` (`export const tokens` map of `'name' → 'var(--name)'`). CSS custom properties consumed by Task 7–9 and `@moonmarks/ui`. Semantic vars: `--color-bg-default`, `--color-bg-surface`, `--color-text-default`, `--color-text-muted`, `--color-border-default`, `--color-accent`, `--color-accent-contrast`, `--chart-1`, `--chart-2`, `--chart-grid`, plus `--space-*`, `--radius-*`.

- [ ] **Step 1: Create the package manifest**

`packages/tokens/package.json`:
```json
{
  "name": "@moonmarks/tokens",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./dist/tokens.ts",
    "./tokens.css": "./dist/theme-light.css",
    "./dark.css": "./dist/theme-dark.css"
  },
  "scripts": {
    "build": "node build.js",
    "lint": "biome check .",
    "fmt": "biome format --write .",
    "typecheck": "tsc --noEmit || true",
    "test": "vitest run"
  },
  "devDependencies": {
    "style-dictionary": "5.5.0",
    "vitest": "catalog:"
  }
}
```
Note: `typecheck` is a no-op guard here (`dist/tokens.ts` is generated); the `|| true` prevents a missing-dist failure before first build. Run `pnpm install`.

`packages/tokens/biome.json`:
```json
{
  "$schema": "https://biomejs.dev/schemas/2.5.4/schema.json",
  "extends": "//",
  "files": { "includes": ["**", "!dist", "!tokens/**"] }
}
```
(Token JSON uses `$value`/`$type` keys; excluded from lint to avoid noise.)

`packages/tokens/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
```

- [ ] **Step 2: Create the token JSON (primitives + semantic)**

`packages/tokens/tokens/primitives/color.json`:
```json
{
  "color": {
    "$type": "color",
    "blue": { "500": { "$value": "#3b82f6" }, "700": { "$value": "#1d4ed8" }, "900": { "$value": "#1e3a8a" } },
    "slate": { "50": { "$value": "#f8fafc" }, "200": { "$value": "#e2e8f0" }, "500": { "$value": "#64748b" }, "800": { "$value": "#1e293b" }, "900": { "$value": "#0f172a" } },
    "white": { "$value": "#ffffff" },
    "green": { "500": { "$value": "#22c55e" } }
  }
}
```

`packages/tokens/tokens/primitives/size.json`:
```json
{
  "space": { "$type": "dimension", "1": { "$value": "4px" }, "2": { "$value": "8px" }, "3": { "$value": "12px" }, "4": { "$value": "16px" }, "6": { "$value": "24px" } },
  "radius": { "$type": "dimension", "sm": { "$value": "4px" }, "md": { "$value": "8px" } }
}
```

`packages/tokens/tokens/semantic/light/color.json`:
```json
{
  "color": {
    "$type": "color",
    "bg": { "default": { "$value": "{color.white}" }, "surface": { "$value": "{color.slate.50}" } },
    "text": { "default": { "$value": "{color.slate.900}" }, "muted": { "$value": "{color.slate.500}" } },
    "border": { "default": { "$value": "{color.slate.200}" } },
    "accent": { "$value": "{color.blue.500}" },
    "accent-contrast": { "$value": "{color.white}" }
  },
  "chart": {
    "$type": "color",
    "1": { "$value": "{color.blue.500}" },
    "2": { "$value": "{color.green.500}" },
    "grid": { "$value": "{color.slate.200}" }
  }
}
```

`packages/tokens/tokens/semantic/dark/color.json`:
```json
{
  "color": {
    "$type": "color",
    "bg": { "default": { "$value": "{color.slate.900}" }, "surface": { "$value": "{color.slate.800}" } },
    "text": { "default": { "$value": "{color.white}" }, "muted": { "$value": "{color.slate.200}" } },
    "border": { "default": { "$value": "{color.slate.800}" } },
    "accent": { "$value": "{color.blue.700}" },
    "accent-contrast": { "$value": "{color.white}" }
  },
  "chart": {
    "$type": "color",
    "1": { "$value": "{color.blue.700}" },
    "2": { "$value": "{color.green.500}" },
    "grid": { "$value": "{color.slate.800}" }
  }
}
```

- [ ] **Step 3: Write `build.js` (Style Dictionary 5, async ESM)**

`packages/tokens/build.js`:
```js
import StyleDictionary from 'style-dictionary';

// Custom format: a typed TS map of CSS-var *references* (built-ins emit resolved
// values; outputReferences only affects CSS). This keeps tokens.ts pointing at
// var(--...) so it stays theme-aware at runtime.
StyleDictionary.registerFormat({
  name: 'typescript/css-var-refs',
  format: ({ dictionary }) =>
    'export const tokens = {\n' +
    dictionary.allTokens.map((t) => `  '${t.name}': 'var(--${t.name})',`).join('\n') +
    '\n} as const;\n\nexport type TokenName = keyof typeof tokens;\n',
});

// Themes are separate builds: semantic names collide across light/dark, so they
// cannot share one source set. Primitives are emitted once (light → :root); the
// dark build filters to semantic-only and keeps var() chains via outputReferences.
// NOTE: the dark build logs a per-token "reference not found in file" warning for
// each filtered-out primitive — this is EXPECTED (the primitive is defined in the
// light :root) and safe to ignore.
const themes = [
  { name: 'light', selector: ':root', semanticOnly: false, emitTs: true },
  { name: 'dark', selector: '[data-theme="dark"]', semanticOnly: true, emitTs: false },
];

for (const theme of themes) {
  const sd = new StyleDictionary({
    source: ['tokens/primitives/**/*.json', `tokens/semantic/${theme.name}/**/*.json`],
    platforms: {
      css: {
        transformGroup: 'css',
        buildPath: 'dist/',
        files: [
          {
            destination: `theme-${theme.name}.css`,
            format: 'css/variables',
            options: { selector: theme.selector, outputReferences: true },
            filter: theme.semanticOnly
              ? (token) => token.filePath.includes('/semantic/')
              : undefined,
          },
        ],
      },
      ...(theme.emitTs && {
        ts: {
          transformGroup: 'css',
          buildPath: 'dist/',
          files: [{ destination: 'tokens.ts', format: 'typescript/css-var-refs' }],
        },
      }),
    },
  });
  await sd.buildAllPlatforms();
}
```

- [ ] **Step 4: Write the failing test**

`packages/tokens/test/build.test.ts`:
```ts
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const dist = join(__dirname, '..', 'dist');

beforeAll(() => {
  execFileSync('node', ['build.js'], { cwd: join(__dirname, '..') });
});

describe('token build', () => {
  it('emits light theme under :root with semantic + primitive vars', () => {
    const css = readFileSync(join(dist, 'theme-light.css'), 'utf8');
    expect(css).toContain(':root');
    expect(css).toContain('--color-bg-default:');
    expect(css).toContain('--color-blue-500:'); // primitive present in :root
    expect(css).toContain('--chart-1:');
  });

  it('emits dark theme under [data-theme="dark"] as semantic overrides', () => {
    const css = readFileSync(join(dist, 'theme-dark.css'), 'utf8');
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toContain('--color-bg-default:');
    expect(css).not.toContain('--color-blue-500:'); // primitives filtered out
  });

  it('emits a typed tokens.ts of var() references', () => {
    const ts = readFileSync(join(dist, 'tokens.ts'), 'utf8');
    expect(ts).toContain("'color-bg-default': 'var(--color-bg-default)'");
    expect(ts).toContain('export type TokenName');
  });
});
```

- [ ] **Step 4b: Run the test to verify it fails**

Run: `pnpm --filter @moonmarks/tokens test`
Expected: FAIL initially only if build.js is broken; otherwise the point is it must GREEN after Step 3. Run once before Step 3 exists to see the failure (missing `dist`), then after.

- [ ] **Step 5: Build + run the test to verify it passes**

Run:
```bash
pnpm --filter @moonmarks/tokens build
pnpm --filter @moonmarks/tokens test
```
Expected: build prints Style Dictionary output (plus expected dark-theme reference warnings); test PASSES 3/3.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(tokens): Style Dictionary two-tier tokens → themed CSS + typed refs"
```

---

### Task 4: `apps/api` — Drizzle schema, D1 config, migration

Sets up the Worker package shell, the `items` Drizzle table, wrangler + drizzle config, and generates the first migration. Deliverable: a migration SQL file exists and matches the schema.

**Files:**
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/biome.json`, `apps/api/wrangler.jsonc`, `apps/api/drizzle.config.ts`, `apps/api/.dev.vars.example`, `apps/api/src/db/schema.ts`, `apps/api/scripts/seed.sql`
- Generated: `apps/api/drizzle/0000_*.sql`

**Interfaces:**
- Produces: `items` table (`drizzle-orm/sqlite-core`) with columns `id` (text PK, uuid), `title`, `category` (text notNull), `value` (integer notNull), `createdAt` (integer notNull, epoch ms). Exports `items`, `type ItemRow = typeof items.$inferSelect`. Consumed by Task 5. D1 binding `DB` in `wrangler.jsonc`.

- [ ] **Step 1: Create the API package manifest + tsconfig**

`apps/api/package.json`:
```json
{
  "name": "@moonmarks/api",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./client": "./src/client.ts"
  },
  "scripts": {
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "cf-typegen": "wrangler types",
    "db:generate": "drizzle-kit generate",
    "db:migrate:local": "wrangler d1 migrations apply moonmarks --local",
    "db:migrate:remote": "wrangler d1 migrations apply moonmarks --remote",
    "db:seed:local": "wrangler d1 execute moonmarks --local --file=./scripts/seed.sql",
    "lint": "biome check .",
    "fmt": "biome format --write .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "hono": "catalog:",
    "@hono/zod-validator": "catalog:",
    "zod": "catalog:",
    "drizzle-orm": "0.45.2",
    "jose": "6.2.3",
    "@moonmarks/shared": "workspace:*"
  },
  "devDependencies": {
    "@moonmarks/typescript-config": "workspace:*",
    "@cloudflare/workers-types": "5.20260716.1",
    "@cloudflare/vitest-pool-workers": "0.18.5",
    "drizzle-kit": "0.31.10",
    "wrangler": "4.111.0",
    "typescript": "catalog:",
    "vitest": "catalog:"
  }
}
```

`apps/api/tsconfig.json`:
```json
{
  "extends": "@moonmarks/typescript-config/workers.json",
  "compilerOptions": {
    "types": [
      "@cloudflare/workers-types/experimental",
      "@cloudflare/vitest-pool-workers/types"
    ]
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
```

`apps/api/biome.json`:
```json
{ "$schema": "https://biomejs.dev/schemas/2.5.4/schema.json", "extends": "//" }
```

Run `pnpm install`.

- [ ] **Step 2: Create `wrangler.jsonc` and dev-vars example**

`apps/api/wrangler.jsonc`:
```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "moonmarks-api",
  "main": "src/index.ts",
  "compatibility_date": "2026-07-01",
  "compatibility_flags": ["nodejs_compat"],
  "vars": {
    // Team domain WITH scheme, NO trailing slash — this is also the exact `iss`.
    "ACCESS_TEAM_DOMAIN": "https://your-team.cloudflareaccess.com",
    // Application Audience (AUD) tag from the Zero Trust dashboard.
    "ACCESS_AUD": "REPLACE_WITH_AUD_TAG",
    // MUST be "false" in production; overridden to "true" only in local .dev.vars.
    "ACCESS_DEV_BYPASS": "false",
    "DEV_USER_EMAIL": "dev@example.com"
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "moonmarks",
      "database_id": "REPLACE_AFTER_wrangler_d1_create",
      "migrations_dir": "drizzle"
    }
  ]
}
```

`apps/api/.dev.vars.example` (copy to `.dev.vars`, which is gitignored):
```
ACCESS_DEV_BYPASS=true
DEV_USER_EMAIL=dev@example.com
```

- [ ] **Step 3: Create the Drizzle schema**

`apps/api/src/db/schema.ts`:
```ts
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const items = sqliteTable('items', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  category: text('category').notNull(),
  value: integer('value').notNull(),
  // Plain epoch-ms integer (no Drizzle date mode) so it is a `number` end-to-end.
  createdAt: integer('created_at')
    .notNull()
    .$defaultFn(() => Date.now()),
});

export type ItemRow = typeof items.$inferSelect;
export type NewItemRow = typeof items.$inferInsert;
```

- [ ] **Step 4: Create `drizzle.config.ts` and seed SQL**

`apps/api/drizzle.config.ts`:
```ts
import { defineConfig } from 'drizzle-kit';

// Only `dialect` is needed for `drizzle-kit generate`; the d1-http driver/creds
// are only required for push/studio against remote D1, which we don't use.
export default defineConfig({
  out: './drizzle',
  schema: './src/db/schema.ts',
  dialect: 'sqlite',
});
```

`apps/api/scripts/seed.sql`:
```sql
INSERT INTO items (id, title, category, value, created_at) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Sea of Tranquility', 'mare', 40, 1700000000000),
  ('22222222-2222-2222-2222-222222222222', 'Tycho Crater', 'crater', 85, 1700000100000),
  ('33333333-3333-3333-3333-333333333333', 'Copernicus', 'crater', 93, 1700000200000),
  ('44444444-4444-4444-4444-444444444444', 'Ocean of Storms', 'mare', 25, 1700000300000);
```

- [ ] **Step 5: Generate the migration**

Run:
```bash
pnpm --filter @moonmarks/api db:generate
```
Expected: creates `apps/api/drizzle/0000_*.sql` containing `CREATE TABLE \`items\`` with the five columns, and a `drizzle/meta/` snapshot.

- [ ] **Step 6: Verify the migration content**

Run: `cat apps/api/drizzle/0000_*.sql`
Expected: SQL includes `\`id\` text PRIMARY KEY`, `\`title\` text NOT NULL`, `\`category\` text NOT NULL`, `\`value\` integer NOT NULL`, `\`created_at\` integer NOT NULL`.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(api): items Drizzle schema, D1/wrangler config, initial migration"
```

---

### Task 5: `apps/api` — CF Access middleware (TDD)

Hono middleware verifying the Access JWT with a dev bypass. Security-critical.

**Files:**
- Create: `apps/api/src/access.ts`, `apps/api/src/errors.ts`
- Test: `apps/api/test/env.d.ts`, `apps/api/test/apply-migrations.ts`, `apps/api/vitest.config.ts`, `apps/api/test/access.test.ts`

**Interfaces:**
- Consumes: nothing from prior tasks.
- Produces: `type AccessIdentity = { email: string; sub: string }`; `type Bindings` (env shape incl. `DB: D1Database`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ACCESS_DEV_BYPASS?`, `DEV_USER_EMAIL?`); `type Variables = { user: AccessIdentity }`; `accessMiddleware` (Hono `MiddlewareHandler<{ Bindings; Variables }>`) that sets `c.set('user', identity)` or throws `HTTPException(401)`. `errors.ts` exports `ApiError` and `registerErrorHandler(app)`. All consumed by Task 6.

- [ ] **Step 1: Create the Vitest (Workers pool) config + test scaffolding**

`apps/api/vitest.config.ts`:
```ts
import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(__dirname, 'drizzle'));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
      }),
    ],
    test: { setupFiles: ['./test/apply-migrations.ts'] },
  };
});
```
Note: `main: "src/index.ts"` in `wrangler.jsonc` is what lets `exports.default.fetch` resolve in tests — it's auto-derived from the wrangler config by the pool. Do not omit it.

`apps/api/test/env.d.ts`:
```ts
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    ACCESS_TEAM_DOMAIN: string;
    ACCESS_AUD: string;
    ACCESS_DEV_BYPASS?: string;
    DEV_USER_EMAIL?: string;
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
}
```

`apps/api/test/apply-migrations.ts`:
```ts
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// Idempotent: applyD1Migrations only applies not-yet-applied migrations.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
```

- [ ] **Step 2: Write the failing test**

`apps/api/test/access.test.ts`:
```ts
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { accessMiddleware, type Bindings, type Variables } from '../src/access';

function appWith(bindings: Partial<Bindings>) {
  const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
  app.use('*', accessMiddleware);
  app.get('/whoami', (c) => c.json(c.get('user')));
  return (headers: Record<string, string> = {}) =>
    app.request('/whoami', { headers }, bindings as Bindings);
}

describe('accessMiddleware', () => {
  it('injects a mock identity when ACCESS_DEV_BYPASS=true', async () => {
    const call = appWith({ ACCESS_DEV_BYPASS: 'true', DEV_USER_EMAIL: 'dev@example.com' });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: 'dev@example.com', sub: 'dev-user' });
  });

  it('returns 401 when no token is present and bypass is off', async () => {
    const call = appWith({
      ACCESS_DEV_BYPASS: 'false',
      ACCESS_TEAM_DOMAIN: 'https://t.cloudflareaccess.com',
      ACCESS_AUD: 'aud',
    });
    const res = await call();
    expect(res.status).toBe(401);
  });

  it('returns 401 for a bogus token', async () => {
    const call = appWith({
      ACCESS_DEV_BYPASS: 'false',
      ACCESS_TEAM_DOMAIN: 'https://t.cloudflareaccess.com',
      ACCESS_AUD: 'aud',
    });
    const res = await call({ 'Cf-Access-Jwt-Assertion': 'not.a.jwt' });
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2b: Run to verify it fails**

Run: `pnpm --filter @moonmarks/api test`
Expected: FAIL — `../src/access` has no export `accessMiddleware`.

- [ ] **Step 3: Write `errors.ts`**

`apps/api/src/errors.ts`:
```ts
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

// Uniform error envelope: { error: { code, message } }
export class ApiError extends HTTPException {
  code: string;
  constructor(status: 400 | 401 | 404 | 500, code: string, message: string) {
    super(status, { message });
    this.code = code;
  }
}

export function errorBody(code: string, message: string) {
  return { error: { code, message } } as const;
}

export function onError(err: Error, c: Context): Response {
  if (err instanceof ApiError) {
    return c.json(errorBody(err.code, err.message), err.status);
  }
  if (err instanceof HTTPException) {
    return c.json(errorBody('http_error', err.message), err.status);
  }
  return c.json(errorBody('internal_error', 'Unexpected error'), 500);
}
```

- [ ] **Step 4: Write `access.ts`**

`apps/api/src/access.ts`:
```ts
import type { MiddlewareHandler } from 'hono';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { ApiError } from './errors';

export interface Bindings {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string; // "https://<team>.cloudflareaccess.com" (also the iss)
  ACCESS_AUD: string; // Application Audience (AUD) tag
  ACCESS_DEV_BYPASS?: string; // "true" only in local .dev.vars
  DEV_USER_EMAIL?: string;
}

export interface AccessIdentity {
  email: string;
  sub: string;
}

export interface Variables {
  user: AccessIdentity;
}

// createRemoteJWKSet caches keys inside the returned closure. Build ONCE at
// module scope so the key set is reused across requests in a warm isolate;
// jose refetches on an unknown `kid` (key rotation) within its own cooldown.
let cachedDomain: string | undefined;
let cachedJWKS: ReturnType<typeof createRemoteJWKSet> | undefined;

function getJWKS(teamDomain: string) {
  if (!cachedJWKS || cachedDomain !== teamDomain) {
    cachedDomain = teamDomain;
    cachedJWKS = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
  }
  return cachedJWKS;
}

function extractIdentity(payload: JWTPayload & { email?: unknown }): AccessIdentity {
  const email = payload.email;
  const sub = payload.sub;
  if (typeof email !== 'string' || typeof sub !== 'string') {
    throw new ApiError(401, 'access_invalid', 'Access JWT missing email or sub');
  }
  return { email, sub };
}

export const accessMiddleware: MiddlewareHandler<{
  Bindings: Bindings;
  Variables: Variables;
}> = async (c, next) => {
  // Dev bypass: ONLY when the var is literally "true" (set in .dev.vars).
  if (c.env.ACCESS_DEV_BYPASS === 'true') {
    c.set('user', { email: c.env.DEV_USER_EMAIL ?? 'dev@example.com', sub: 'dev-user' });
    await next();
    return;
  }

  const token = c.req.header('Cf-Access-Jwt-Assertion');
  if (!token) {
    throw new ApiError(401, 'access_missing', 'Missing Cloudflare Access JWT');
  }

  try {
    const { payload } = await jwtVerify(token, getJWKS(c.env.ACCESS_TEAM_DOMAIN), {
      issuer: c.env.ACCESS_TEAM_DOMAIN,
      audience: c.env.ACCESS_AUD,
      algorithms: ['RS256'], // Access signs with RS256; pin to prevent alg confusion.
    });
    c.set('user', extractIdentity(payload));
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(401, 'access_denied', 'Invalid Cloudflare Access JWT');
  }
  await next();
};
```

- [ ] **Step 5: Run to verify it passes**

Run: `pnpm --filter @moonmarks/api test`
Expected: PASS — 3/3 (bypass identity, 401 no-token, 401 bad-token).

- [ ] **Step 6: Typecheck + commit**

```bash
pnpm --filter @moonmarks/api typecheck
git add -A
git commit -m "feat(api): Cloudflare Access JWT middleware with dev bypass"
```

---

### Task 6: `apps/api` — Hono app, CRUD routes, RPC AppType + client (TDD)

The full API surface with routes chained for RPC inference, wired to Access + Drizzle. This is the API's keystone.

**Files:**
- Create: `apps/api/src/index.ts`, `apps/api/src/client.ts`
- Test: `apps/api/test/items.test.ts`

**Interfaces:**
- Consumes: `items`, `ItemRow` (Task 4); `accessMiddleware`, `Bindings`, `Variables`, `AccessIdentity` (Task 5); `onError` (Task 5); `CreateItemSchema` (Task 2).
- Produces: `export type AppType` (from the chained routes value); `apps/api/src/client.ts` exports `makeClient(...) => Client`, `type Client`, and re-exports `type AppType`. Consumed by Task 8 (web).

- [ ] **Step 1: Write the failing test**

`apps/api/test/items.test.ts`:
```ts
import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

// Dev bypass is ON in the test env (wrangler.jsonc vars → miniflare), so /api/me
// returns the mock identity and no real JWT is needed.
async function api(path: string, init?: RequestInit) {
  return exports.default.fetch(`https://example.com${path}`, init);
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM items').run();
});

describe('items API', () => {
  it('GET /api/me returns the dev identity', async () => {
    const res = await api('/api/me');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email: 'dev@example.com' });
  });

  it('GET /api/health reports db connectivity', async () => {
    const res = await api('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', db: true });
  });

  it('POST then GET returns the created item', async () => {
    const created = await api('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Moon', category: 'space', value: 7 }),
    });
    expect(created.status).toBe(201);
    const item = (await created.json()) as { id: string; title: string; value: number };
    expect(item.title).toBe('Moon');
    expect(typeof item.id).toBe('string');
    expect(typeof item.createdAt).toBe('number');

    const list = await api('/api/items');
    expect(list.status).toBe(200);
    const items = (await list.json()) as unknown[];
    expect(items).toHaveLength(1);
  });

  it('POST rejects invalid body with 400', async () => {
    const res = await api('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '', category: 'x', value: -1 }),
    });
    expect(res.status).toBe(400);
  });

  it('DELETE removes an item; deleting a missing id is 404', async () => {
    const created = await api('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Gone', category: 'space', value: 1 }),
    });
    const { id } = (await created.json()) as { id: string };

    const del = await api(`/api/items/${id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    expect(await del.json()).toEqual({ id });

    const missing = await api('/api/items/does-not-exist', { method: 'DELETE' });
    expect(missing.status).toBe(404);
  });
});
```

- [ ] **Step 1b: Ensure dev bypass is on in the test env**

Confirm `apps/api/wrangler.jsonc` `vars` has `"ACCESS_DEV_BYPASS": "false"`. For tests, override it to `"true"` via miniflare in `vitest.config.ts` so `/api/me` resolves without a JWT. Edit the `cloudflareTest` block:

```ts
miniflare: {
  bindings: {
    TEST_MIGRATIONS: migrations,
    ACCESS_DEV_BYPASS: 'true',
    DEV_USER_EMAIL: 'dev@example.com',
  },
},
```

- [ ] **Step 1c: Run to verify it fails**

Run: `pnpm --filter @moonmarks/api test`
Expected: FAIL — `../src/index` default export missing / routes 404.

- [ ] **Step 2: Write `src/index.ts` (routes chained for RPC)**

`apps/api/src/index.ts`:
```ts
import { zValidator } from '@hono/zod-validator';
import { CreateItemSchema } from '@moonmarks/shared';
import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { accessMiddleware, type Bindings, type Variables } from './access';
import { items } from './db/schema';
import { ApiError, onError } from './errors';

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.onError(onError);

// Verify Access identity on every /api route (dev bypass handled inside).
app.use('/api/*', accessMiddleware);

// CRITICAL: chain every route in ONE expression so endpoint types accumulate
// onto `routes`. AppType is inferred from this value, not from `app`.
const routes = app
  .get('/api/me', (c) => c.json(c.get('user')))
  .get('/api/health', async (c) => {
    try {
      await c.env.DB.prepare('SELECT 1').first();
      return c.json({ status: 'ok', db: true } as const);
    } catch {
      return c.json({ status: 'ok', db: false } as const);
    }
  })
  .get('/api/items', async (c) => {
    const db = drizzle(c.env.DB);
    const rows = await db.select().from(items).all();
    return c.json(rows);
  })
  .post('/api/items', zValidator('json', CreateItemSchema), async (c) => {
    const db = drizzle(c.env.DB);
    const input = c.req.valid('json');
    const [created] = await db.insert(items).values(input).returning();
    return c.json(created, 201);
  })
  .delete('/api/items/:id', async (c) => {
    const db = drizzle(c.env.DB);
    const id = c.req.param('id');
    const [deleted] = await db.delete(items).where(eq(items.id, id)).returning({ id: items.id });
    if (!deleted) throw new ApiError(404, 'not_found', `Item ${id} not found`);
    return c.json({ id: deleted.id });
  });

export type AppType = typeof routes;

export default app;
```

- [ ] **Step 3: Run to verify it passes**

Run: `pnpm --filter @moonmarks/api test`
Expected: PASS — all `items API` + `access` tests green.

- [ ] **Step 4: Write the RPC client factory**

`apps/api/src/client.ts`:
```ts
import { hc } from 'hono/client';
import type { AppType } from './index';

// Precompiled client type — recommended for IDE perf; consumers import this.
export type Client = ReturnType<typeof hc<AppType>>;

export const makeClient = (...args: Parameters<typeof hc<AppType>>): Client =>
  hc<AppType>(...args);

export type { AppType };
```

- [ ] **Step 5: Typecheck + commit**

```bash
pnpm --filter @moonmarks/api typecheck
git add -A
git commit -m "feat(api): Hono CRUD routes, Access-guarded, RPC AppType + hc client"
```
Expected: typecheck exits 0 (confirms the chained `AppType` compiles).

---

### Task 7: `apps/web` — Vite app shell, router, tokens wiring (TDD)

The React app boots with file-based routing, the token CSS, and the Vite dev proxy to the Worker. Deliverable: the app builds and the root route renders.

**Files:**
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/biome.json`, `apps/web/index.html`, `apps/web/vite.config.ts`, `apps/web/vitest.config.ts`, `apps/web/test/setup.ts`, `apps/web/src/main.tsx`, `apps/web/src/router.tsx`, `apps/web/src/routes/__root.tsx`, `apps/web/src/routes/index.tsx`, `apps/web/src/styles/app.css`
- Test: `apps/web/src/routes/index.test.tsx`

**Interfaces:**
- Consumes: `@moonmarks/tokens` CSS (`./tokens.css`, `./dark.css`) + typed `tokens` map.
- Produces: the mounted app, `router`, and a dashboard route shell that Task 9 fills in. Vite dev server proxies `/api` → `http://localhost:8787`.

- [ ] **Step 1: Create the web package manifest + tsconfig**

`apps/web/package.json`:
```json
{
  "name": "@moonmarks/web",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "lint": "biome check .",
    "fmt": "biome format --write .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "react": "catalog:",
    "react-dom": "catalog:",
    "react-is": "^19",
    "@tanstack/react-router": "1.170.18",
    "@tanstack/react-query": "5.101.2",
    "@tanstack/react-table": "8.21.3",
    "zustand": "5.0.14",
    "recharts": "3.9.2",
    "@base-ui/react": "1.6.0",
    "@moonmarks/api": "workspace:*",
    "@moonmarks/shared": "workspace:*",
    "@moonmarks/tokens": "workspace:*",
    "@moonmarks/ui": "workspace:*"
  },
  "devDependencies": {
    "@moonmarks/typescript-config": "workspace:*",
    "@tanstack/router-plugin": "1.168.20",
    "@tanstack/react-router-devtools": "1.167.0",
    "@vitejs/plugin-react": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:",
    "@testing-library/react": "16.3.2",
    "@testing-library/dom": "10.4.1",
    "@testing-library/jest-dom": "6.9.1",
    "@testing-library/user-event": "14.6.1",
    "happy-dom": "20.10.6",
    "@types/react": "catalog:",
    "@types/react-dom": "catalog:",
    "typescript": "catalog:",
    "browserslist": "^4.24.0",
    "lightningcss": "1.32.0"
  }
}
```
Note: `@moonmarks/ui` is created in Task 9's prerequisite; if implementing strictly in order, add it to deps when Task 9 lands. Run `pnpm install`.

`apps/web/tsconfig.json`:
```json
{
  "extends": "@moonmarks/typescript-config/react.json",
  "include": ["src", "vite.config.ts", "vitest.config.ts"]
}
```

`apps/web/biome.json`:
```json
{
  "$schema": "https://biomejs.dev/schemas/2.5.4/schema.json",
  "extends": "//",
  "files": { "includes": ["**", "!src/routeTree.gen.ts"] }
}
```

- [ ] **Step 2: Create `index.html` + Vite config (router plugin, Lightning CSS, proxy)**

`apps/web/index.html`:
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>moonmarks</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`apps/web/vite.config.ts`:
```ts
import react from '@vitejs/plugin-react';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import browserslist from 'browserslist';
import { browserslistToTargets } from 'lightningcss';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // MUST come before @vitejs/plugin-react.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
  ],
  css: {
    transformer: 'lightningcss',
    lightningcss: {
      targets: browserslistToTargets(browserslist('>= 0.25%')),
      // CSS Modules config MUST live here under lightningcss — the top-level
      // css.modules key is a silent no-op with the lightningcss transformer.
      cssModules: {
        pattern: '[name]__[local]__[hash]',
        dashedIdents: false, // KEEP false so global token vars aren't rehashed.
      },
    },
  },
  build: { cssMinify: 'lightningcss' },
  server: {
    proxy: {
      // Same-origin /api in dev → local Worker (wrangler dev on :8787).
      '/api': { target: 'http://localhost:8787', changeOrigin: true },
    },
  },
});
```

- [ ] **Step 3: Create the router + routes + entry + global CSS**

`apps/web/src/styles/app.css`:
```css
@import '@moonmarks/tokens/tokens.css';
@import '@moonmarks/tokens/dark.css';

/* Base UI portal isolation + iOS Safari dialog fix. */
:root { isolation: isolate; }
body {
  position: relative;
  margin: 0;
  background: var(--color-bg-default);
  color: var(--color-text-default);
  font-family: system-ui, sans-serif;
}
```

`apps/web/src/routes/__root.tsx`:
```tsx
import { Outlet, createRootRoute } from '@tanstack/react-router';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: () => <div>404 Not Found</div>,
});

function RootComponent() {
  return (
    <>
      <Outlet />
      {import.meta.env.DEV && <TanStackRouterDevtools position="bottom-right" />}
    </>
  );
}
```

`apps/web/src/routes/index.tsx`:
```tsx
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({ component: Dashboard });

function Dashboard() {
  return (
    <main style={{ padding: 'var(--space-6)' }}>
      <h1>moonmarks</h1>
    </main>
  );
}
```

`apps/web/src/router.tsx`:
```tsx
import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
```

`apps/web/src/main.tsx`:
```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
import { router } from './router';
import './styles/app.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } },
});

const rootElement = document.getElementById('root');
if (rootElement && !rootElement.innerHTML) {
  ReactDOM.createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}
```

- [ ] **Step 4: Generate the route tree, then write the failing test**

Run `pnpm --filter @moonmarks/api ... ` is not needed here; generate the route tree by starting Vite once (it writes `src/routeTree.gen.ts`):
```bash
pnpm --filter @moonmarks/tokens build   # tokens dist must exist for the CSS import
pnpm --filter @moonmarks/web exec vite build
```
Expected: build succeeds and `apps/web/src/routeTree.gen.ts` now exists.

`apps/web/vitest.config.ts`:
```ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
});
```

`apps/web/test/setup.ts`:
```ts
import '@testing-library/jest-dom/vitest';
```

`apps/web/src/routes/index.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Route } from './index';

describe('dashboard route', () => {
  it('renders the app title', () => {
    const Dashboard = Route.options.component!;
    render(<Dashboard />);
    expect(screen.getByRole('heading', { name: 'moonmarks' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 5: Run the test**

Run: `pnpm --filter @moonmarks/web test`
Expected: PASS — heading found.

- [ ] **Step 6: Typecheck, build, commit**

```bash
pnpm --filter @moonmarks/web typecheck
pnpm --filter @moonmarks/web build
git add -A
git commit -m "feat(web): Vite + TanStack Router shell, token CSS, dev API proxy"
```

---

### Task 8: `apps/web` — typed API client, query hooks, Zustand theme (TDD)

Wires the `hc` client to the API's `AppType`, the TanStack Query hooks with optimistic updates, and the persisted theme store.

**Files:**
- Create: `apps/web/src/api.ts`, `apps/web/src/queries/items.ts`, `apps/web/src/stores/theme.ts`, `apps/web/src/components/ThemeToggle.tsx`
- Test: `apps/web/src/stores/theme.test.ts`

**Interfaces:**
- Consumes: `makeClient`, `type Client`, `type AppType` from `@moonmarks/api/client`; `Item`, `CreateItem` from `@moonmarks/shared`.
- Produces: `client` (a `Client` instance); `itemKeys` (query-key factory); hooks `useMe()`, `useItems()`, `useCreateItem()`, `useDeleteItem()`; `useThemeStore` (Zustand, persisted) with `theme`, `setTheme`, `toggle`; `ThemeToggle` component. Consumed by Task 9.

- [ ] **Step 1: Write the failing test (theme store)**

`apps/web/src/stores/theme.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { useThemeStore } from './theme';

describe('theme store', () => {
  beforeEach(() => {
    useThemeStore.setState({ theme: 'light' });
    document.documentElement.removeAttribute('data-theme');
  });

  it('toggles light → dark and writes data-theme to <html>', () => {
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('setTheme applies the attribute', () => {
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
```

- [ ] **Step 1b: Run to verify it fails**

Run: `pnpm --filter @moonmarks/web test src/stores/theme.test.ts`
Expected: FAIL — `./theme` not found.

- [ ] **Step 2: Write the theme store**

`apps/web/src/stores/theme.ts`:
```ts
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type Theme = 'light' | 'dark';

interface ThemeStore {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggle: () => void;
}

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
}

// Zustand v5 requires the curried create<T>()(...) form for correct inference.
export const useThemeStore = create<ThemeStore>()(
  persist(
    (set, get) => ({
      theme: 'light',
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      toggle: () => get().setTheme(get().theme === 'light' ? 'dark' : 'light'),
    }),
    {
      name: 'moonmarks-theme',
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.theme);
      },
    },
  ),
);
```

- [ ] **Step 3: Run to verify it passes**

Run: `pnpm --filter @moonmarks/web test src/stores/theme.test.ts`
Expected: PASS — 2/2.

- [ ] **Step 4: Write the typed API client**

`apps/web/src/api.ts`:
```ts
import { makeClient } from '@moonmarks/api/client';

// Same-origin '/' in dev (Vite proxies /api → Worker); VITE_API_URL in prod.
const baseUrl = import.meta.env.VITE_API_URL ?? '/';

export const client = makeClient(baseUrl, { init: { credentials: 'include' } });
```

- [ ] **Step 5: Write the query hooks**

`apps/web/src/queries/items.ts`:
```ts
import type { CreateItem, Item } from '@moonmarks/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '../api';

export const itemKeys = {
  all: ['items'] as const,
  me: ['me'] as const,
};

export function useMe() {
  return useQuery({
    queryKey: itemKeys.me,
    queryFn: async () => {
      const res = await client.api.me.$get();
      if (!res.ok) throw new Error('Failed to load identity');
      return res.json();
    },
  });
}

export function useItems() {
  return useQuery({
    queryKey: itemKeys.all,
    queryFn: async () => {
      const res = await client.api.items.$get();
      if (!res.ok) throw new Error('Failed to load items');
      return (await res.json()) as Item[];
    },
  });
}

export function useCreateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateItem) => {
      const res = await client.api.items.$post({ json: input });
      if (!res.ok) throw new Error('Failed to create item');
      return (await res.json()) as Item;
    },
    // v5 (mid-2026): onMutate receives (variables, context) where context.client
    // is the QueryClient; the returned value arrives as `onMutateResult`.
    onMutate: async (input, context) => {
      await context.client.cancelQueries({ queryKey: itemKeys.all });
      const previous = context.client.getQueryData<Item[]>(itemKeys.all) ?? [];
      const optimistic: Item = {
        id: `optimistic-${previous.length}`,
        createdAt: 0,
        ...input,
      };
      context.client.setQueryData<Item[]>(itemKeys.all, [...previous, optimistic]);
      return { previous };
    },
    onError: (_err, _input, onMutateResult, context) => {
      if (onMutateResult?.previous) {
        context.client.setQueryData(itemKeys.all, onMutateResult.previous);
      }
    },
    onSettled: (_data, _err, _input, _res, context) =>
      context.client.invalidateQueries({ queryKey: itemKeys.all }),
  });
}

export function useDeleteItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await client.api.items[':id'].$delete({ param: { id } });
      if (!res.ok) throw new Error('Failed to delete item');
      return (await res.json()) as { id: string };
    },
    onMutate: async (id, context) => {
      await context.client.cancelQueries({ queryKey: itemKeys.all });
      const previous = context.client.getQueryData<Item[]>(itemKeys.all) ?? [];
      context.client.setQueryData<Item[]>(
        itemKeys.all,
        previous.filter((i) => i.id !== id),
      );
      return { previous };
    },
    onError: (_err, _id, onMutateResult, context) => {
      if (onMutateResult?.previous) {
        context.client.setQueryData(itemKeys.all, onMutateResult.previous);
      }
    },
    onSettled: (_data, _err, _id, _res, context) =>
      context.client.invalidateQueries({ queryKey: itemKeys.all }),
  });
}
```

- [ ] **Step 6: Write the ThemeToggle component**

`apps/web/src/components/ThemeToggle.tsx`:
```tsx
import { useThemeStore } from '../stores/theme';

export function ThemeToggle() {
  const theme = useThemeStore((s) => s.theme);
  const toggle = useThemeStore((s) => s.toggle);
  return (
    <button type="button" onClick={toggle}>
      Theme: {theme}
    </button>
  );
}
```

- [ ] **Step 7: Typecheck + commit**

```bash
pnpm --filter @moonmarks/web typecheck
git add -A
git commit -m "feat(web): typed hc client, item query hooks, persisted theme store"
```
Expected: typecheck exits 0 — confirms the `hc` client method names (`client.api.items[':id'].$delete`) type-check against the API's `AppType`.

---

### Task 9: `packages/ui` + `apps/web` dashboard (Table, form, chart) (TDD)

The `items` slice UI: a Base UI create form, TanStack Table with delete, and a Recharts category chart. Includes the minimal `@moonmarks/ui` wrappers.

**Files:**
- Create: `packages/ui/package.json`, `packages/ui/tsconfig.json`, `packages/ui/biome.json`, `packages/ui/src/Button.tsx`, `packages/ui/src/Field.tsx`, `packages/ui/src/index.ts`
- Create: `apps/web/src/components/ItemForm.tsx`, `apps/web/src/components/ItemsTable.tsx`, `apps/web/src/components/CategoryChart.tsx`, `apps/web/src/styles/chart.css`
- Modify: `apps/web/src/routes/index.tsx` (compose the dashboard)
- Test: `apps/web/src/components/ItemForm.test.tsx`, `apps/web/src/components/ItemsTable.test.tsx`

**Interfaces:**
- Consumes: `useItems`, `useCreateItem`, `useDeleteItem`, `useMe` (Task 8); `ThemeToggle` (Task 8); `CreateItemSchema`, `Item` (Task 2); `@base-ui/react`, `@tanstack/react-table`, `recharts`.
- Produces: `@moonmarks/ui` exports `Button`, `Field` (re-exported Base UI wrappers); `ItemForm`, `ItemsTable`, `CategoryChart`; a composed dashboard route.

- [ ] **Step 1: Create the `@moonmarks/ui` package**

`packages/ui/package.json`:
```json
{
  "name": "@moonmarks/ui",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "lint": "biome check .",
    "fmt": "biome format --write .",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": { "@base-ui/react": "1.6.0" },
  "peerDependencies": { "react": "catalog:", "react-dom": "catalog:" },
  "devDependencies": {
    "@moonmarks/typescript-config": "workspace:*",
    "@types/react": "catalog:",
    "typescript": "catalog:"
  }
}
```

`packages/ui/tsconfig.json`:
```json
{ "extends": "@moonmarks/typescript-config/react.json", "include": ["src"] }
```

`packages/ui/biome.json`:
```json
{ "$schema": "https://biomejs.dev/schemas/2.5.4/schema.json", "extends": "//" }
```

`packages/ui/src/Button.tsx`:
```tsx
import { Button as BaseButton } from '@base-ui/react/button';

export const Button = BaseButton;
```

`packages/ui/src/Field.tsx`:
```tsx
import { Field as BaseField } from '@base-ui/react/field';

export const Field = BaseField;
```

`packages/ui/src/index.ts`:
```ts
export { Button } from './Button';
export { Field } from './Field';
```

Run `pnpm install` (and confirm `@moonmarks/ui` is in `apps/web` deps — it is, per Task 7).

- [ ] **Step 2: Write the failing ItemForm test**

`apps/web/src/components/ItemForm.test.tsx`:
```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.fn();
vi.mock('../queries/items', () => ({
  useCreateItem: () => ({ mutate: create, isPending: false }),
}));

import { ItemForm } from './ItemForm';

function wrap(ui: ReactNode) {
  const qc = new QueryClient();
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

beforeEach(() => create.mockReset());

describe('ItemForm', () => {
  it('submits a valid item', async () => {
    render(wrap(<ItemForm />));
    await userEvent.type(screen.getByLabelText(/title/i), 'Moon');
    await userEvent.type(screen.getByLabelText(/category/i), 'space');
    await userEvent.clear(screen.getByLabelText(/value/i));
    await userEvent.type(screen.getByLabelText(/value/i), '7');
    await userEvent.click(screen.getByRole('button', { name: /add item/i }));
    expect(create).toHaveBeenCalledWith({ title: 'Moon', category: 'space', value: 7 });
  });

  it('does not submit an invalid (empty title) item', async () => {
    render(wrap(<ItemForm />));
    await userEvent.type(screen.getByLabelText(/category/i), 'space');
    await userEvent.click(screen.getByRole('button', { name: /add item/i }));
    expect(create).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2b: Run to verify it fails**

Run: `pnpm --filter @moonmarks/web test src/components/ItemForm.test.tsx`
Expected: FAIL — `./ItemForm` not found.

- [ ] **Step 3: Write `ItemForm.tsx`**

`apps/web/src/components/ItemForm.tsx`:
```tsx
import { CreateItemSchema } from '@moonmarks/shared';
import { Field } from '@moonmarks/ui';
import { type FormEvent, useState } from 'react';
import { useCreateItem } from '../queries/items';

export function ItemForm() {
  const { mutate, isPending } = useCreateItem();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = CreateItemSchema.safeParse({
      title: String(form.get('title') ?? ''),
      category: String(form.get('category') ?? ''),
      value: Number(form.get('value') ?? 0),
    });
    if (!parsed.success) {
      setError('Please fill in all fields with a non-negative value.');
      return;
    }
    setError(null);
    mutate(parsed.data);
    e.currentTarget.reset();
  }

  return (
    <form onSubmit={onSubmit}>
      <Field.Root>
        <Field.Label htmlFor="title">Title</Field.Label>
        <Field.Control id="title" name="title" required />
      </Field.Root>
      <Field.Root>
        <Field.Label htmlFor="category">Category</Field.Label>
        <Field.Control id="category" name="category" required />
      </Field.Root>
      <Field.Root>
        <Field.Label htmlFor="value">Value</Field.Label>
        <Field.Control id="value" name="value" type="number" defaultValue={0} min={0} />
      </Field.Root>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={isPending}>
        Add item
      </button>
    </form>
  );
}
```
Note: use `htmlFor`/`id` so `getByLabelText` resolves in tests. If `Field.Label` does not forward `htmlFor`, wrap the control in the label or pass the prop through the Base UI `render` prop — verify against Base UI 1.6 at implementation and adjust.

- [ ] **Step 4: Run to verify ItemForm passes**

Run: `pnpm --filter @moonmarks/web test src/components/ItemForm.test.tsx`
Expected: PASS — 2/2.

- [ ] **Step 5: Write the failing ItemsTable test**

`apps/web/src/components/ItemsTable.test.tsx`:
```tsx
import type { Item } from '@moonmarks/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ItemsTable } from './ItemsTable';

const rows: Item[] = [
  { id: 'a', title: 'Tycho', category: 'crater', value: 85, createdAt: 1 },
  { id: 'b', title: 'Mare', category: 'mare', value: 40, createdAt: 2 },
];

describe('ItemsTable', () => {
  it('renders a row per item', () => {
    render(<ItemsTable items={rows} onDelete={vi.fn()} />);
    expect(screen.getByText('Tycho')).toBeInTheDocument();
    expect(screen.getByText('Mare')).toBeInTheDocument();
  });

  it('calls onDelete with the row id', async () => {
    const onDelete = vi.fn();
    render(<ItemsTable items={rows} onDelete={onDelete} />);
    const buttons = screen.getAllByRole('button', { name: /delete/i });
    await userEvent.click(buttons[0]!);
    expect(onDelete).toHaveBeenCalledWith('a');
  });
});
```

- [ ] **Step 6: Write `ItemsTable.tsx`**

`apps/web/src/components/ItemsTable.tsx`:
```tsx
import type { Item } from '@moonmarks/shared';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useMemo } from 'react';

interface Props {
  items: Item[];
  onDelete: (id: string) => void;
}

export function ItemsTable({ items, onDelete }: Props) {
  const columns = useMemo<ColumnDef<Item>[]>(
    () => [
      { header: 'Title', accessorKey: 'title' },
      { header: 'Category', accessorKey: 'category' },
      { header: 'Value', accessorKey: 'value' },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <button type="button" onClick={() => onDelete(row.original.id)}>
            Delete
          </button>
        ),
      },
    ],
    [onDelete],
  );

  const table = useReactTable({ data: items, columns, getCoreRowModel: getCoreRowModel() });

  return (
    <table>
      <thead>
        {table.getHeaderGroups().map((hg) => (
          <tr key={hg.id}>
            {hg.headers.map((h) => (
              <th key={h.id}>
                {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

- [ ] **Step 7: Run to verify ItemsTable passes**

Run: `pnpm --filter @moonmarks/web test src/components/ItemsTable.test.tsx`
Expected: PASS — 2/2.

- [ ] **Step 8: Write the chart + compose the dashboard**

`apps/web/src/styles/chart.css`:
```css
.chart { width: 100%; height: 320px; }
```

`apps/web/src/components/CategoryChart.tsx`:
```tsx
import type { Item } from '@moonmarks/shared';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import '../styles/chart.css';

export function CategoryChart({ items }: { items: Item[] }) {
  const data = useMemo(() => {
    const totals = new Map<string, number>();
    for (const it of items) totals.set(it.category, (totals.get(it.category) ?? 0) + it.value);
    return [...totals].map(([category, total]) => ({ category, total }));
  }, [items]);

  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
          <XAxis dataKey="category" />
          <YAxis width="auto" />
          <Tooltip />
          <Bar dataKey="total" fill="var(--chart-1)" radius={4} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
```

`apps/web/src/routes/index.tsx` (replace the Task 7 shell):
```tsx
import { createFileRoute } from '@tanstack/react-router';
import { CategoryChart } from '../components/CategoryChart';
import { ItemForm } from '../components/ItemForm';
import { ItemsTable } from '../components/ItemsTable';
import { ThemeToggle } from '../components/ThemeToggle';
import { useDeleteItem, useItems, useMe } from '../queries/items';

export const Route = createFileRoute('/')({ component: Dashboard });

function Dashboard() {
  const me = useMe();
  const items = useItems();
  const del = useDeleteItem();

  return (
    <main style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-6)' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1>moonmarks</h1>
          {me.data && <p>Signed in as {me.data.email}</p>}
        </div>
        <ThemeToggle />
      </header>

      <ItemForm />

      {items.isLoading && <p>Loading…</p>}
      {items.isError && <p role="alert">Failed to load items.</p>}
      {items.data && (
        <>
          <CategoryChart items={items.data} />
          <ItemsTable items={items.data} onDelete={(id) => del.mutate(id)} />
        </>
      )}
    </main>
  );
}
```

- [ ] **Step 9: Run full web test suite + typecheck + build**

Run:
```bash
pnpm --filter @moonmarks/web test
pnpm --filter @moonmarks/web typecheck
pnpm --filter @moonmarks/web build
```
Expected: all tests pass; typecheck clean; build emits `dist/`.

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat(web): items dashboard — Base UI form, TanStack Table, Recharts chart"
```

---

### Task 10: End-to-end wiring, deploy docs, full-repo verification

Ties it together: a top-level README with the exact setup/deploy runbook, a root Vitest project config, and a green full-repo `turbo` run.

**Files:**
- Create: `README.md` (replace stub), `vitest.config.ts` (root, optional aggregate)
- Verify: whole-repo `turbo` tasks.

**Interfaces:**
- Consumes: everything.
- Produces: documented, reproducible setup + deploy; a single green `pnpm build && pnpm lint && pnpm typecheck && pnpm test`.

- [ ] **Step 1: Write the root README runbook**

`README.md`:
```markdown
# moonmarks

Turborepo monorepo: Hono Worker API (Cloudflare Workers + D1 + Access) and a
React web app (Vite → Cloudflare Pages), sharing types via Hono RPC.

## Prerequisites
- Node >= 22, pnpm 11 (`corepack enable`)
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
       pnpm --filter @moonmarks/web exec wrangler pages deploy dist --project-name moonmarks
   Set `VITE_API_URL=https://api.moonmarks.<domain>` in the Pages build env.

## Scripts (root)
- `pnpm build` · `pnpm dev` · `pnpm lint` · `pnpm fmt` · `pnpm typecheck` · `pnpm test`
```

- [ ] **Step 2: Add the root Vitest aggregate config (optional convenience)**

`vitest.config.ts` (repo root):
```ts
import { defineConfig } from 'vitest/config';

// Run every package's tests in one command. Per-project `test` options are NOT
// inherited — each package keeps its own vitest.config.ts.
export default defineConfig({
  test: {
    projects: [
      'packages/shared/vitest.config.ts',
      'packages/tokens/vitest.config.ts',
      'apps/api/vitest.config.ts',
      'apps/web/vitest.config.ts',
    ],
  },
});
```

- [ ] **Step 3: Full-repo build**

Run: `pnpm build`
Expected: Turbo runs in dependency order — `@moonmarks/tokens` build emits `dist/` first (dark-theme reference warnings are expected), then `web` builds. Exit 0.

- [ ] **Step 4: Full-repo lint + typecheck**

Run:
```bash
pnpm lint
pnpm typecheck
```
Expected: both exit 0 across all packages. (Typecheck proves the Hono `AppType` flows through `hc` into the web hooks with matching method names.)

- [ ] **Step 5: Full-repo tests**

Run: `pnpm test`
Expected: shared (5), tokens (3), api (access 3 + items 5), web (theme 2 + ItemForm 2 + ItemsTable 2 + dashboard 1) — all green.

- [ ] **Step 6: Manual smoke (documented, optional in CI)**

Run `pnpm dev`, open http://localhost:5173. Expected: dashboard shows "Signed in as dev@example.com", the seeded items in the table, a bar chart of totals by category; adding an item inserts a row and updates the chart; deleting removes it; the theme toggle flips `data-theme` and restyles via token vars.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "docs: setup/deploy runbook + root test aggregate; full-repo green"
```

---

## Self-Review

**Spec coverage** — every spec section maps to a task:
- Repo layout `apps/*` + `packages/{config,shared,tokens,ui}` → Tasks 1, 2, 3, 9 (+ config in 1).
- Hono RPC contract (AppType, hc) → Tasks 6, 8.
- Style Dictionary two-tier tokens → CSS + TS → Task 3.
- CF Access JWT verify + dev bypass → Task 5 (+ prod-vs-test bypass in 5/6).
- Drizzle + D1 + migrations → Task 4.
- Full CRUD items slice (Table, Recharts, Query mutations, Zustand) → Tasks 8, 9.
- Topology A (Worker + Pages, one Access app, Vite proxy) → Tasks 7 (proxy), 10 (deploy).
- Biome lint+format, Turbo pipelines, Vitest (Workers pool + web) → Tasks 1, 5, 6, 7, 9, 10.
- Success criteria 1–6 → Task 10 Steps 3–6.

**Type consistency** — `Item`/`CreateItem` defined once (Task 2) and imported everywhere; binding `DB` consistent (Tasks 4/5/6); route paths and `hc` accessors (`client.api.items[':id'].$delete`) match the chained routes (Task 6 ↔ Task 8); `AccessIdentity`/`Bindings`/`Variables` produced in Task 5 and consumed in Task 6; token var names (`--color-*`, `--chart-*`) produced in Task 3 and consumed in Tasks 7/9.

**Known implementation-time checks (flagged, not placeholders):**
- Base UI 1.6 `Field.Label htmlFor` forwarding (Task 9 Step 3) — verify and adjust to the label-wrap pattern if needed.
- All pinned patch versions — verify against the registry on first install; bump patch levels freely, flag any major that has moved.
