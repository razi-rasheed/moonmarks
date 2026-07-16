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
