#!/bin/bash
# PreToolUse hook for Bash tool.
# Blocks dangerous commands and wrong-workspace package installs.

INPUT=$(cat)
COMMAND=$(printf '%s' "$INPUT" | python3 -c "import sys, json; print(json.load(sys.stdin).get('tool_input', {}).get('command', ''))" 2>/dev/null)

if [ -z "$COMMAND" ]; then
  exit 0
fi

# ── 1. Block destructive commands ───────────────────────────────────
if printf '%s' "$COMMAND" | grep -qE '(^|[^[:alnum:]])rm[[:space:]]+-rf?[[:space:]]+/([^a-zA-Z]|$)'; then
  echo "BLOCKED: 'rm -rf /' or root path deletion. Confirm with user explicitly first." >&2
  exit 2
fi

if printf '%s' "$COMMAND" | grep -qE 'git[[:space:]]+reset[[:space:]]+--hard'; then
  echo "BLOCKED: 'git reset --hard' is destructive. Confirm with user first; consider 'git stash' instead." >&2
  exit 2
fi

if printf '%s' "$COMMAND" | grep -qE 'git[[:space:]]+push[[:space:]]+(--force|-f)([[:space:]]|$)'; then
  echo "BLOCKED: 'git push --force' rewrites remote history. Confirm with user first." >&2
  exit 2
fi

if printf '%s' "$COMMAND" | grep -qE 'git[[:space:]]+(clean[[:space:]]+-fd|checkout[[:space:]]+\.)'; then
  echo "BLOCKED: 'git clean -fd' / 'git checkout .' discards uncommitted work. Confirm with user." >&2
  exit 2
fi

# ── 2. Workspace-aware package install validation ──────────────────
# mediasoup is server-only (native build, server side)
if printf '%s' "$COMMAND" | grep -qE '(pnpm[[:space:]]+(add|install)|npm[[:space:]]+install|yarn[[:space:]]+add)([[:space:]]|.*[[:space:]])(mediasoup)([[:space:]]|@|$)' \
   && ! printf '%s' "$COMMAND" | grep -qE '(mediasoup-client)' ; then
  if ! printf '%s' "$COMMAND" | grep -qE '(-F[[:space:]]+server|--filter[[:space:]]+server|workspace=server|cd[[:space:]]+apps/server)'; then
    echo "BLOCKED: 'mediasoup' must be installed in apps/server only." >&2
    echo "        Use:  pnpm -F server add mediasoup" >&2
    exit 2
  fi
fi

# mediasoup-client is web-only
if printf '%s' "$COMMAND" | grep -qE '(pnpm[[:space:]]+(add|install)|npm[[:space:]]+install|yarn[[:space:]]+add).*mediasoup-client'; then
  if ! printf '%s' "$COMMAND" | grep -qE '(-F[[:space:]]+web|--filter[[:space:]]+web|workspace=web|cd[[:space:]]+apps/web)'; then
    echo "BLOCKED: 'mediasoup-client' must be installed in apps/web only." >&2
    echo "        Use:  pnpm -F web add mediasoup-client" >&2
    exit 2
  fi
fi

# ── 3. Block --no-verify on git commands (bypassing hooks) ──────────
if printf '%s' "$COMMAND" | grep -qE 'git[[:space:]]+(commit|push|merge).*--no-verify'; then
  echo "BLOCKED: '--no-verify' bypasses git hooks (commit-msg, pre-commit)." >&2
  echo "        Fix the underlying issue instead. If hook is wrong, update .githooks/." >&2
  exit 2
fi

# ── 4. Validate inline 'git commit -m' messages ────────────────────
# Best-effort: only validate simple inline messages.
# Skip when shell substitution ($(...) or backticks) is used — let .githooks/commit-msg handle it.
if printf '%s' "$COMMAND" | grep -qE '^[[:space:]]*git[[:space:]]+commit'; then
  if ! printf '%s' "$COMMAND" | grep -qE '\$\(' && ! printf '%s' "$COMMAND" | grep -qE '`'; then
    MSG=$(printf '%s' "$COMMAND" | python3 -c "
import sys, shlex
cmd = sys.stdin.read()
try:
    tokens = shlex.split(cmd)
except Exception:
    sys.exit(0)
for i, t in enumerate(tokens):
    if t in ('-m', '--message') and i + 1 < len(tokens):
        print(tokens[i+1])
        sys.exit(0)
" 2>/dev/null)

    if [ -n "$MSG" ]; then
      FIRST_LINE=$(printf '%s' "$MSG" | head -1)
      if ! printf '%s' "$FIRST_LINE" | grep -qE '^(Merge|Revert|fixup!|squash!) '; then
        if ! printf '%s' "$FIRST_LINE" | grep -qE '^(feat|fix|refactor|perf|docs|style|test|chore|ci|build|revert)(\([a-z][a-z0-9-]*\))?(!)?: [a-z가-힣].{1,}$'; then
          echo "BLOCKED: commit message does not follow Conventional Commits." >&2
          echo "        Got:      \"$FIRST_LINE\"" >&2
          echo "        Expected: <type>(<scope>): <subject>" >&2
          echo "        See:      .claude/rules/git-commits.md" >&2
          exit 2
        fi
        LEN=$(printf '%s' "$FIRST_LINE" | awk '{print length}')
        if [ "$LEN" -gt 70 ]; then
          echo "BLOCKED: commit subject is $LEN chars (max 70)." >&2
          echo "        Move details to commit body via HEREDOC." >&2
          exit 2
        fi
      fi
    fi
  fi
fi

exit 0
