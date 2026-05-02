#!/bin/bash
# PostToolUse hook for Write/Edit tools.
# Auto-formats code and emits soft warnings.

INPUT=$(cat)
FILE_PATH=$(printf '%s' "$INPUT" | python3 -c "import sys, json; print(json.load(sys.stdin).get('tool_input',{}).get('file_path',''))" 2>/dev/null)

if [ -z "$FILE_PATH" ] || [ ! -f "$FILE_PATH" ]; then
  exit 0
fi

# Only operate on JS/TS files
if ! printf '%s' "$FILE_PATH" | grep -qE '\.(ts|tsx|js|jsx|mjs|cjs)$'; then
  exit 0
fi

PROJECT_ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"

# ── 1. Prettier auto-format (best effort) ──────────────────────
if [ -f "$PROJECT_ROOT/package.json" ] && command -v pnpm >/dev/null 2>&1; then
  (cd "$PROJECT_ROOT" && pnpm exec prettier --write --log-level silent "$FILE_PATH" 2>/dev/null) || true
fi

# ── 2. Soft warnings ──────────────────────────────────────────
# `any` type usage
if grep -qE '(:[[:space:]]*any\b|<any>|as[[:space:]]+any\b)' "$FILE_PATH" 2>/dev/null; then
  echo "NOTE: 'any' type used in $FILE_PATH — consider a stricter type." >&2
fi

# console.log in server code (final check after write)
if printf '%s' "$FILE_PATH" | grep -qE '/apps/server/.*\.(ts|js)$'; then
  if grep -qE 'console\.(log|warn|error)' "$FILE_PATH" 2>/dev/null; then
    echo "NOTE: console.* found in $FILE_PATH — server should use pino logger." >&2
  fi
fi

# TODO/FIXME tracking
if grep -qE '(TODO|FIXME|XXX|HACK)' "$FILE_PATH" 2>/dev/null; then
  COUNT=$(grep -cE '(TODO|FIXME|XXX|HACK)' "$FILE_PATH" 2>/dev/null)
  echo "NOTE: $COUNT TODO/FIXME marker(s) in $FILE_PATH." >&2
fi

exit 0
