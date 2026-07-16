# Renovate + Lefthook Tooling — Design

**Date:** 2026-07-17
**Status:** Approved for planning
**Scope:** Add automated dependency updates (Renovate) and git hooks (Lefthook:
`pre-commit` + `post-checkout`) to the moonmarks monorepo, plus a minimal CI
workflow required to gate Renovate automerge.

---

## Goal

Introduce repeatable dependency maintenance and local quality/setup automation
without weakening the repo's existing supply-chain and Corepack policies:

- **Renovate** — automated dependency-update PRs, delivered via the hosted Mend
  GitHub App (no self-hosted infra), with patch/minor **devDependency** automerge
  gated on CI.
- **Lefthook** — `pre-commit` full quality gate (Biome + typecheck + test) and a
  `post-checkout` branch-setup script adapted from an existing Husky script.
- **CI workflow** — a minimal GitHub Actions pipeline so automerge waits on real
  verification.

## Non-Goals

- Migrating from an existing hook manager (there is none today — greenfield).
- A comprehensive CI/CD or deploy pipeline (only the verification checks needed
  to gate automerge and give PR feedback).
- Changing pnpm catalog contents, `allowBuilds`, or `minimumReleaseAgeExclude`.

## Current State (verified 2026-07-17)

- No `.husky/`, no `.lefthook/`, no `core.hooksPath`, no custom `.git/hooks`.
- No `.nvmrc`. `package.json` currently sets `engines.node: ">=22"` and
  `packageManager: "pnpm@11.13.1"` (Corepack). This work bumps the Node floor to
  `>=24` (see Components 1 and 4).
- No `.github/` directory (no CI, no Renovate config).
- `corepack` is available locally (0.34.6).
- `pnpm-workspace.yaml` has `minimumReleaseAgeExclude` but **no explicit base
  `minimumReleaseAge` value** — noted; not modified by this work.
- Root scripts: `build`, `dev`, `lint`, `fmt`, `typecheck`, `test` (each
  `turbo run <task>`). Biome (`@biomejs/biome` 2.5.4) is a root devDependency.

---

## Component 1 — Lefthook install & wiring

- **Bump `engines.node` in the root `package.json` to `">=24"`** (was `">=22"`),
  keeping it in sync with `.nvmrc` (Component 4) and the CI `setup-node` step.
  Also update the `README.md` "Prerequisites" line (currently "Node >= 22") to
  match, so the runbook and `engines` don't contradict.
- Add `lefthook` as a **root `devDependency`**.
- Add `"prepare": "lefthook install"` to the **root** `package.json` `scripts`.
  Rationale: the root project's own lifecycle scripts are not subject to the
  repo's dependency-`allowBuilds` block, so hooks wire up on `pnpm install`
  without adding lefthook to `allowBuilds` or otherwise touching supply-chain
  policy. `lefthook install` is idempotent.
- All hook config lives in a single `lefthook.yml` at the repo root.

## Component 2 — `pre-commit` hook (full gate)

```yaml
pre-commit:
  skip: [merge, rebase]
  parallel: false
  commands:
    biome:
      glob: "*.{ts,tsx,js,jsx,json,jsonc,css}"
      run: pnpm exec biome check --write --no-errors-on-unmatched {staged_files}
      stage_fixed: true
    typecheck:
      run: pnpm turbo run typecheck
    test:
      run: pnpm turbo run test
```

- **Biome** runs on staged files only, auto-fixes, and re-stages fixed files.
  `pnpm exec biome` resolves the root devDependency binary directly (avoids the
  `turbo run lint` path). `--no-errors-on-unmatched` prevents failures when the
  staged set contains no Biome-relevant files.
- **typecheck** and **test** run repo-wide via Turbo (cannot be meaningfully
  scoped to staged files; Turbo's cache makes no-op re-runs cheap). Both depend
  on `^build` per the existing `turbo.json`, so upstream packages build first.
- Ordered (`parallel: false`) so formatting settles before typecheck/test.
- `skip: [merge, rebase]` avoids firing during merges/rebases.
- **Escape hatch:** `git commit --no-verify` for intentional WIP commits.
- **Cost:** on a cold Turbo cache, typecheck+test add seconds; acceptable per the
  chosen full-gate scope.

## Component 3 — `post-checkout` hook (adapted "lefthook way")

`lefthook.yml`:

```yaml
post-checkout:
  scripts:
    "sync.sh":
      runner: sh
```

`.lefthook/post-checkout/sync.sh` (executable) — mirrors the source Husky
script's intent, adapted. Lefthook forwards the git `post-checkout` args
(`$1` = previous HEAD, `$2` = new HEAD, `$3` = branch-checkout flag) to the
script.

```sh
#!/usr/bin/env sh
set -e

# Skip in CI.
[ -n "$CI" ] && exit 0

# $3 is 1 for a branch checkout, 0 for a file checkout. Only act on branches.
[ "$3" = "1" ] || exit 0

echo "📦 Branch changed! Running setup sequence..."

# Node sync via nvm, if nvm and an .nvmrc are present.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
if [ -f .nvmrc ] && command -v nvm >/dev/null 2>&1; then
  nvm use >/dev/null 2>&1 || {
    echo "⬇️ Node version from .nvmrc not installed. Installing..."
    nvm install
  }
fi

# pnpm via Corepack (respects the packageManager pin — no global npm install).
if ! command -v pnpm >/dev/null 2>&1; then
  echo "⬇️ pnpm not found. Enabling via Corepack..."
  corepack enable
fi

# Conditional install: missing node_modules, or any (root or nested) manifest
# changed between the two checkout commits.
if [ ! -d node_modules ]; then
  echo "⚠️ node_modules not found. Running pnpm install..."
  pnpm install
elif git diff --name-only "$1" "$2" | grep -Eq '(^|/)(package\.json|pnpm-lock\.yaml)$'; then
  echo "🔄 Dependency manifests changed. Running pnpm install..."
  pnpm install
else
  echo "✅ Dependencies are up to date. Skipping install."
fi

# Build on every branch switch is intentionally DISABLED (heavy). Opt in by
# uncommenting:
# echo "🚀 Running project build..."
# pnpm run build
```

Adaptations vs. the source script:
1. **Removed** `. "$(dirname -- "$0")/_/husky.sh"` — Husky-specific shim,
   incompatible with Lefthook.
2. **`corepack enable`** replaces `npm install -g pnpm` (Corepack owns pnpm here).
3. **Manifest grep broadened** from root-only (`^package\.json$`) to also match
   nested workspace manifests (`apps/*/package.json`, `packages/*/package.json`).
4. **Build step disabled** by default (commented opt-in).
5. Everything else preserved: `set -e`, CI guard, branch-only guard, nvm
   use/install, conditional install semantics.

## Component 4 — `.nvmrc`

Add repo-root `.nvmrc` pinning the **Node 24 LTS line** via its LTS codename
alias:

```
lts/krypton
```

`lts/krypton` is the nvm alias for the Node 24 LTS release line (Krypton),
resolving to the newest 24.x LTS. It is understood by `nvm use`/`nvm install` and
by `actions/setup-node`'s `node-version-file`, so hooks and CI share one source.
Consistent with the bumped `engines.node: ">=24"` (which uses range syntax that
`.nvmrc` does not support). Renovate's `nvm` manager keeps it updated.

> Implementation note: confirm the Node 24 LTS codename is `krypton` at build
> time (`nvm ls-remote --lts` / nodejs.org release schedule) before committing.

## Component 5 — Renovate config (`renovate.json`, Mend hosted app)

Committed `renovate.json` at repo root; the Mend Renovate GitHub App is enabled
once on the repository (no tokens, no self-hosted workflow).

```jsonc
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": [
    "config:recommended",
    ":dependencyDashboard",
    ":semanticCommits",
    "schedule:weekly"
  ],
  "minimumReleaseAge": "3 days",
  "platformAutomerge": true,
  "packageRules": [
    {
      "description": "Automerge patch & minor devDependencies once checks pass",
      "matchDepTypes": ["devDependencies"],
      "matchUpdateTypes": ["patch", "minor"],
      "automerge": true
    }
  ]
}
```

- **pnpm catalog:** Renovate's pnpm manager reads the `catalog:` block in
  `pnpm-workspace.yaml` and raises PRs updating catalog versions — no extra
  config required.
- **`minimumReleaseAge: "3 days"`** applies a supply-chain delay mirroring the
  repo's intent (the pnpm-side base value is currently unset; this is the
  Renovate-side safeguard, not a change to pnpm config).
- **Automerge** is limited to patch/minor **devDependencies**. Production
  `dependencies` and every `major` update always require a human merge.
- **`platformAutomerge: true`** lets GitHub merge once required checks pass
  (relies on the CI check from Component 6 plus branch protection — see below).
- Semantic commit messages match the repo's existing conventional-commit style.

## Component 6 — Minimal CI workflow (`.github/workflows/ci.yml`)

Required so Renovate automerge waits on real verification and PRs get feedback.

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: corepack enable
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build
```

- `corepack enable` before `setup-node` so the `cache: pnpm` option finds pnpm.
- `node-version-file: .nvmrc` reuses Component 4 as the single Node-version
  source.
- Discrete steps for clear failure attribution. Turbo resolves task dependency
  order within each invocation (`test`/`typecheck` build upstream first).
- **Note:** the local "`pnpm lint` → eslint not found" behavior seen previously is
  a local shell-hook artifact, not a repo defect; on clean CI `pnpm lint`
  (`turbo run lint` → Biome) runs correctly.
- **Manual follow-up (documented, outside code):** enable the Mend Renovate app
  and add a branch-protection rule on `main` requiring the `verify` check, so
  automerge (and human PRs) cannot merge without green CI.

---

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Modify | `package.json` (root) | Bump `engines.node` to `>=24`; add `lefthook` devDep + `prepare` script |
| Modify | `README.md` | Update "Prerequisites" Node version to `>= 24` |
| Create | `lefthook.yml` | `pre-commit` + `post-checkout` hook config |
| Create | `.lefthook/post-checkout/sync.sh` | Adapted branch-setup script (executable) |
| Create | `.nvmrc` | Node 24 LTS line (`lts/krypton`) |
| Create | `renovate.json` | Renovate config (Mend hosted) |
| Create | `.github/workflows/ci.yml` | PR/main verification pipeline |

## Testing / Verification Strategy

Hooks and config are not unit-tested; they are verified behaviorally:

1. **Lefthook install:** `pnpm install` (or `pnpm exec lefthook install`) creates
   `.git/hooks/pre-commit` and `.git/hooks/post-checkout` referencing Lefthook.
2. **pre-commit:** stage a deliberately mis-formatted `.ts` file → commit →
   Biome auto-fixes and re-stages; a type error or failing test blocks the
   commit; `--no-verify` bypasses.
3. **post-checkout:** `git checkout` to another branch with `$3=1` → script runs
   the setup sequence; a file checkout (`$3=0`) and `CI=1` both no-op.
4. **CI workflow:** validated by opening a PR and observing the `verify` job run
   install → lint → typecheck → test → build to green.
5. **Renovate config:** `pnpm dlx renovate-config-validator renovate.json` passes;
   full behavior confirmed once the Mend app is enabled and raises PRs.

## Constraints & Invariants (unchanged by this work)

- Do not weaken pnpm supply-chain policy (`minimumReleaseAge`,
  `minimumReleaseAgeExclude`) or `allowBuilds`.
- Corepack owns pnpm; never `npm install -g pnpm`.
- Node ≥ 24; `engines.node` and `.nvmrc` stay in sync and are the single
  Node-version source for hooks and CI.
- `pre-commit` must be bypassable (`--no-verify`) and must not run in merge/rebase.
- `post-checkout` must be a no-op in CI and on file (non-branch) checkouts.
```
