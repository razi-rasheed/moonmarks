# Renovate + Lefthook Tooling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add automated dependency updates (Renovate, Mend hosted app) and git hooks (Lefthook `pre-commit` + `post-checkout`) to the moonmarks monorepo, bump the Node floor to 24 LTS, and add a minimal CI workflow that gates Renovate automerge.

**Architecture:** Six additive units — a Node-version bump (`engines` + `.nvmrc` + README), Lefthook installed via a root `prepare` script with a full-gate `pre-commit`, an adapted `post-checkout` setup script, a committed `renovate.json`, and a `.github/workflows/ci.yml` verification pipeline. No existing behavior changes; no code paths touched.

**Tech Stack:** Lefthook 2.x, Renovate (Mend hosted), GitHub Actions, pnpm 11 (Corepack), Turborepo, Biome 2.5.4, Node 24 LTS.

**Source spec:** `docs/superpowers/specs/2026-07-17-renovate-lefthook-tooling-design.md`

## Global Constraints

- Node **≥ 24**; `engines.node` (`">=24"`) and `.nvmrc` (`lts/krypton`, the Node 24 LTS line) stay in sync and are the single Node-version source for hooks and CI.
- **Corepack owns pnpm** — never `npm install -g pnpm`; use `corepack enable`.
- Do **not** weaken pnpm supply-chain policy (`minimumReleaseAge`, `minimumReleaseAgeExclude`) or `allowBuilds`. The `lefthook` npm package ships a `postinstall`, so pnpm 11 **requires** an explicit `allowBuilds` decision for it (commands hard-fail otherwise); set `allowBuilds.lefthook: false` (build **declined** — the conservative choice; hooks still work via lefthook's `bin` wrapper). Do **not** approve it (`true`). Wire hooks via the root project's own `prepare` script.
- `pre-commit` must be bypassable (`git commit --no-verify`) and must not run during merge/rebase.
- `post-checkout` must be a no-op in CI (`$CI` set) and on file (non-branch) checkouts (`$3 = 0`).
- Automerge is limited to **patch/minor devDependencies**; production `dependencies` and all `major` updates always require a human merge.
- Commits use conventional-commit style (matches existing history).

---

### Task 1: Node 24 LTS floor (engines + `.nvmrc` + README)

**Files:**
- Modify: `package.json:5-7` (root `engines.node`)
- Modify: `README.md:16` (Prerequisites Node version)
- Create: `.nvmrc`

**Interfaces:**
- Consumes: nothing.
- Produces: `.nvmrc` containing `lts/krypton` — read by the Task 3 post-checkout script (`nvm use`) and the Task 5 CI `setup-node` (`node-version-file`).

- [ ] **Step 1: Confirm the Node 24 LTS codename**

Run: `nvm ls-remote --lts 2>/dev/null | grep -i krypton | tail -1` (or check https://nodejs.org/en/about/previous-releases).
Expected: a `v24.x.x (LTS: Krypton)` line, confirming the codename is `krypton`. If the codename differs, use the actual codename in Step 2 and note it in the commit.

- [ ] **Step 2: Create `.nvmrc`**

`.nvmrc` (repo root), exact contents:
```
lts/krypton
```

- [ ] **Step 3: Bump `engines.node`**

In `package.json`, change:
```json
  "engines": {
    "node": ">=22"
  },
```
to:
```json
  "engines": {
    "node": ">=24"
  },
```

- [ ] **Step 4: Update the README prerequisite**

In `README.md`, change line 16 from:
```
- Node >= 22, pnpm 11 (`corepack enable`)
```
to:
```
- Node >= 24, pnpm 11 (`corepack enable`)
```

- [ ] **Step 5: Verify consistency**

Run:
```bash
node --version                                   # v24.x — satisfies >=24
nvm version lts/krypton 2>/dev/null || nvm ls-remote --lts | grep -i krypton | tail -1
grep -n '">=24"\|>= 24' package.json README.md
```
Expected: local Node is 24.x; nvm resolves `lts/krypton` to a v24 release; both files show the bumped version. No occurrence of `>=22` / `>= 22` remains in these two files.

- [ ] **Step 6: Commit**

```bash
git add package.json README.md .nvmrc
git commit -m "chore(tooling): bump Node floor to 24 LTS (engines, .nvmrc, README)"
```

---

### Task 2: Lefthook install + `pre-commit` full gate

**Files:**
- Modify: `package.json:8-20` (add `prepare` script + `lefthook` devDependency)
- Create: `lefthook.yml`

**Interfaces:**
- Consumes: root scripts `typecheck` / `test` (`turbo run …`), root devDep `@biomejs/biome`.
- Produces: `lefthook.yml` with a `pre-commit` block (Task 3 appends a `post-checkout` block to the same file); wired `.git/hooks/pre-commit`.

- [ ] **Step 1: Add Lefthook as a root devDependency**

In `package.json` `devDependencies`, add `"lefthook": "2.1.10"` (verify this is the current latest at install time with `pnpm view lefthook version`; bump the patch/minor freely, flag any major move):
```json
  "devDependencies": {
    "turbo": "2.10.5",
    "typescript": "7.0.2",
    "@biomejs/biome": "2.5.4",
    "lefthook": "2.1.10"
  }
```

- [ ] **Step 2: Add the `prepare` script**

In `package.json` `scripts`, add a `prepare` entry (runs on `pnpm install`, wiring git hooks without touching `allowBuilds`):
```json
  "scripts": {
    "build": "turbo run build",
    "dev": "turbo run dev",
    "lint": "turbo run lint",
    "fmt": "turbo run fmt",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test",
    "prepare": "lefthook install"
  },
```

- [ ] **Step 3: Write `lefthook.yml` with the `pre-commit` gate**

`lefthook.yml` (repo root):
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

- [ ] **Step 4: Install dependencies and wire hooks**

Run:
```bash
pnpm install
pnpm exec lefthook install
```
Expected: `pnpm install` completes (runs `prepare`); `lefthook install` reports hooks synchronized.

- [ ] **Step 5: Verify the hook is wired**

Run: `test -f .git/hooks/pre-commit && grep -q lefthook .git/hooks/pre-commit && echo WIRED`
Expected: prints `WIRED` (the `.git/hooks/pre-commit` stub delegates to Lefthook).

- [ ] **Step 6: Verify `pre-commit` runs green on a clean, staged tree**

Run:
```bash
git add -A
pnpm exec lefthook run pre-commit
```
Expected: `biome`, `typecheck`, and `test` all run and pass (exit 0). Biome touches only staged files; Turbo may build upstream first.

- [ ] **Step 7: Verify Biome autofix + restage on a bad fixture**

Run:
```bash
printf 'export const x = {a:1,b:2}\n' > /tmp/lh-fixture.ts
cp /tmp/lh-fixture.ts scratch-fixture.ts
git add scratch-fixture.ts
pnpm exec lefthook run pre-commit
git diff --cached --name-only | grep scratch-fixture.ts && echo "RESTAGED"
cat scratch-fixture.ts   # should now be Biome-formatted (single quotes, spacing, semicolon)
```
Expected: Biome reformats `scratch-fixture.ts`, it stays staged (`RESTAGED`).
Cleanup: `git rm -f --cached scratch-fixture.ts && rm -f scratch-fixture.ts`.

- [ ] **Step 8: Commit**

```bash
git add package.json pnpm-lock.yaml lefthook.yml
git commit -m "chore(tooling): add Lefthook with a Biome+typecheck+test pre-commit gate"
```

---

### Task 3: Lefthook `post-checkout` branch-setup script

**Files:**
- Modify: `lefthook.yml` (append a `post-checkout` block)
- Create: `.lefthook/post-checkout/sync.sh` (executable)

**Interfaces:**
- Consumes: `.nvmrc` (Task 1); Corepack; `pnpm`.
- Produces: `.git/hooks/post-checkout` delegating to Lefthook, which runs `sync.sh` with git's post-checkout args (`$1` prev HEAD, `$2` new HEAD, `$3` branch flag).

- [ ] **Step 1: Append the `post-checkout` block to `lefthook.yml`**

Add to `lefthook.yml`:
```yaml
post-checkout:
  scripts:
    "sync.sh":
      runner: sh
```

- [ ] **Step 2: Create the setup script**

`.lefthook/post-checkout/sync.sh`, exact contents:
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

- [ ] **Step 3: Make the script executable and re-wire hooks**

Run:
```bash
chmod +x .lefthook/post-checkout/sync.sh
pnpm exec lefthook install
test -f .git/hooks/post-checkout && grep -q lefthook .git/hooks/post-checkout && echo WIRED
```
Expected: prints `WIRED`.

- [ ] **Step 4: Verify the guards (no-op paths) by invoking the script directly**

Run:
```bash
HEAD_SHA=$(git rev-parse HEAD)
# file checkout ($3=0) → no output, exit 0
sh .lefthook/post-checkout/sync.sh "$HEAD_SHA" "$HEAD_SHA" 0; echo "exit=$?"
# CI guard → no output, exit 0
CI=1 sh .lefthook/post-checkout/sync.sh "$HEAD_SHA" "$HEAD_SHA" 1; echo "exit=$?"
```
Expected: both print only `exit=0` (no "Branch changed" banner).

- [ ] **Step 5: Verify the branch path runs and skips install when manifests are unchanged**

Run:
```bash
HEAD_SHA=$(git rev-parse HEAD)
sh .lefthook/post-checkout/sync.sh "$HEAD_SHA" "$HEAD_SHA" 1
```
Expected: prints the "📦 Branch changed!" banner and ends with "✅ Dependencies are up to date. Skipping install." (same-SHA diff is empty; `node_modules` exists). It must NOT run `pnpm install`.

- [ ] **Step 6: Verify via a real branch checkout round-trip**

Run:
```bash
git checkout -b tmp-posthook-check
git checkout -
git branch -D tmp-posthook-check
```
Expected: the real `.git/hooks/post-checkout` fires on each branch switch, printing the banner and the "up to date" line — no `pnpm install`, no build.

- [ ] **Step 7: Commit**

```bash
git add lefthook.yml .lefthook/post-checkout/sync.sh
git commit -m "chore(tooling): add Lefthook post-checkout branch-setup script"
```

---

### Task 4: Renovate config (`renovate.json`)

**Files:**
- Create: `renovate.json`

**Interfaces:**
- Consumes: nothing at build time (the Mend hosted app reads it after enablement).
- Produces: dependency-update PRs; patch/minor devDep automerge gated on the Task 5 CI check.

- [ ] **Step 1: Write `renovate.json`**

`renovate.json` (repo root):
```json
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

- [ ] **Step 2: Validate the config**

Run: `pnpm dlx --package renovate renovate-config-validator renovate.json`
Expected: `Config validated successfully` (or the validator's success message). Requires network. If offline, fall back to `node -e "JSON.parse(require('fs').readFileSync('renovate.json','utf8')); console.log('valid JSON')"` and note the validator was deferred.

- [ ] **Step 3: Commit**

```bash
git add renovate.json
git commit -m "chore(tooling): add Renovate config (Mend hosted, devDep patch/minor automerge)"
```

---

### Task 5: Minimal CI workflow (`.github/workflows/ci.yml`)

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `.nvmrc` (Task 1) via `node-version-file`; root scripts `lint`/`typecheck`/`test`/`build`.
- Produces: a `verify` status check on PRs and `main` pushes — the gate Renovate automerge waits on.

- [ ] **Step 1: Write the workflow**

`.github/workflows/ci.yml`:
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

- [ ] **Step 2: Verify the workflow is valid YAML and well-formed**

Run:
```bash
node -e "const y=require('fs').readFileSync('.github/workflows/ci.yml','utf8'); if(!/jobs:\s/.test(y)||!/verify:/.test(y)) throw new Error('missing job'); console.log('ci.yml structure ok')"
```
Expected: prints `ci.yml structure ok`. (Full validation happens when the PR runs the workflow; if `actionlint` is available locally, run it too.)

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add PR/main verification workflow (install, lint, typecheck, test, build)"
```

---

## Post-Implementation Manual Steps (documented — cannot be automated here)

These are outside the codebase and must be done by a maintainer with repo admin:

1. Enable the **Mend Renovate GitHub App** on the repository (https://github.com/apps/renovate).
2. Add a **branch-protection rule on `main`** requiring the CI `verify` check to pass. Without a required check, `platformAutomerge` would let patch/minor devDep updates merge unverified.

---

## Self-Review

**Spec coverage** — every spec component maps to a task:
- Node 24 floor (engines + `.nvmrc` + README) → Task 1.
- Lefthook install & wiring + `pre-commit` gate → Task 2.
- `post-checkout` adapted script → Task 3.
- Renovate config (Mend hosted, curated + devDep automerge) → Task 4.
- Minimal CI workflow → Task 5.
- Manual follow-ups (enable app, branch protection) → documented section above.

**Placeholder scan** — no TBD/TODO; every file's exact contents and every command with expected output are inline.

**Type/name consistency** — `.nvmrc` value `lts/krypton` is produced in Task 1 and consumed identically in Task 3 (`nvm use`) and Task 5 (`node-version-file`). Root scripts `lint`/`typecheck`/`test`/`build` referenced in Tasks 2 and 5 match the existing `package.json`. `lefthook.yml` is created in Task 2 and extended (not recreated) in Task 3. The automerge rule (Task 4) depends on the `verify` check (Task 5), reflected in ordering and the manual branch-protection step.

**Known implementation-time checks (flagged, not placeholders):**
- Node 24 LTS codename (`krypton`) — confirm against nvm/nodejs.org (Task 1 Step 1).
- `lefthook` latest version — verify/bump patch at install (Task 2 Step 1).
- `renovate-config-validator` needs network; JSON-parse fallback documented (Task 4 Step 2).
