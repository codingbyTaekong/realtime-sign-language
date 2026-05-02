#!/bin/bash
# Stop hook.
# Soft reminder before Claude stops: lint suggestion + checklist update reminder.

PROJECT_ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$PROJECT_ROOT" || exit 0

# Only operate inside a git repo
if ! git rev-parse --git-dir >/dev/null 2>&1; then
  exit 0
fi

CHANGED_UNSTAGED=$(git diff --name-only 2>/dev/null)
CHANGED_STAGED=$(git diff --cached --name-only 2>/dev/null)
CHANGED_UNTRACKED=$(git ls-files --others --exclude-standard 2>/dev/null)
ALL_CHANGED=$(printf '%s\n%s\n%s' "$CHANGED_UNSTAGED" "$CHANGED_STAGED" "$CHANGED_UNTRACKED" | grep -v '^$' | sort -u)

if [ -z "$ALL_CHANGED" ]; then
  exit 0
fi

# ── 1. TypeScript files changed → suggest type-check ───────────
if printf '%s' "$ALL_CHANGED" | grep -qE '\.(ts|tsx)$'; then
  echo "Reminder: TypeScript files changed. Run 'pnpm type-check' before finalizing." >&2
fi

# ── 2. Code changed but no checklist/phase doc updated ─────────
CODE_CHANGED=$(printf '%s' "$ALL_CHANGED" | grep -E '(apps|packages)/.*\.(ts|tsx|js|jsx)$' | head -1)
DOCS_CHANGED=$(printf '%s' "$ALL_CHANGED" | grep -E 'docs/(phase|CURRENT_PHASE|DECISIONS)' | head -1)

if [ -n "$CODE_CHANGED" ] && [ -z "$DOCS_CHANGED" ]; then
  echo "Reminder: code changed but no docs/phase*.md or docs/CURRENT_PHASE.md update." >&2
  echo "          Consider updating the phase checklist or current-phase status." >&2
fi

# ── 3. New socket events check (4-place sync rule) ─────────────
SHARED_TYPE_CHANGED=$(printf '%s' "$ALL_CHANGED" | grep -E 'packages/shared/types/signaling\.ts$' | head -1)
if [ -n "$SHARED_TYPE_CHANGED" ]; then
  SERVER_HANDLER_CHANGED=$(printf '%s' "$ALL_CHANGED" | grep -E 'apps/server/src/signaling/' | head -1)
  WEB_HOOK_CHANGED=$(printf '%s' "$ALL_CHANGED" | grep -E 'apps/web/(hooks|app)/' | head -1)
  if [ -z "$SERVER_HANDLER_CHANGED" ] || [ -z "$WEB_HOOK_CHANGED" ] || [ -z "$DOCS_CHANGED" ]; then
    echo "Reminder: signaling.ts changed but the 4-place sync may be incomplete." >&2
    echo "          Verify: types ✓ / server handler / web hook / phase doc checklist." >&2
  fi
fi

exit 0
