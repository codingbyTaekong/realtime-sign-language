#!/bin/bash
# PreToolUse hook for Write/Edit tools.
# Enforces module boundaries, blocks secrets, warns on hardcoded values.

INPUT=$(cat)

FILE_PATH=$(printf '%s' "$INPUT" | python3 -c "import sys, json; d=json.load(sys.stdin); print(d.get('tool_input',{}).get('file_path',''))" 2>/dev/null)
CONTENT=$(printf '%s' "$INPUT" | python3 -c "
import sys, json
d = json.load(sys.stdin)
ti = d.get('tool_input', {})
# Write uses 'content', Edit uses 'new_string'
print(ti.get('content', '') or ti.get('new_string', ''))
" 2>/dev/null)

if [ -z "$FILE_PATH" ]; then
  exit 0
fi

# ── 1. .env file write — warn user ──────────────────────────────
if printf '%s' "$FILE_PATH" | grep -qE '\.env(\.|$)'; then
  echo "WARNING: writing/editing .env file ($FILE_PATH). Verify no real secrets are committed and .gitignore covers this path." >&2
fi

# ── 2. Cross-app imports (apps/web ↔ apps/server) ───────────────
if printf '%s' "$FILE_PATH" | grep -qE '/apps/web/'; then
  if printf '%s' "$CONTENT" | grep -qE "from[[:space:]]+['\"][^'\"]*apps/server"; then
    echo "BLOCKED: apps/web cannot import from apps/server." >&2
    echo "        Move shared code to packages/shared." >&2
    exit 2
  fi
fi

if printf '%s' "$FILE_PATH" | grep -qE '/apps/server/'; then
  if printf '%s' "$CONTENT" | grep -qE "from[[:space:]]+['\"][^'\"]*apps/web"; then
    echo "BLOCKED: apps/server cannot import from apps/web." >&2
    exit 2
  fi
fi

# ── 3. mediasoup vs mediasoup-client misuse ─────────────────────
if printf '%s' "$FILE_PATH" | grep -qE '/apps/web/'; then
  if printf '%s' "$CONTENT" | grep -qE "from[[:space:]]+['\"]mediasoup['\"]"; then
    echo "BLOCKED: 'mediasoup' (server native) imported in apps/web." >&2
    echo "        Browser code must use 'mediasoup-client'." >&2
    exit 2
  fi
fi

if printf '%s' "$FILE_PATH" | grep -qE '/apps/server/'; then
  if printf '%s' "$CONTENT" | grep -qE "from[[:space:]]+['\"]mediasoup-client['\"]"; then
    echo "BLOCKED: 'mediasoup-client' (browser) imported in apps/server." >&2
    echo "        Server code must use 'mediasoup'." >&2
    exit 2
  fi
fi

# ── 4. socket.io vs socket.io-client misuse ─────────────────────
if printf '%s' "$FILE_PATH" | grep -qE '/apps/web/' && printf '%s' "$CONTENT" | grep -qE "from[[:space:]]+['\"]socket\.io['\"]"; then
  echo "BLOCKED: 'socket.io' (server) imported in apps/web. Use 'socket.io-client'." >&2
  exit 2
fi

if printf '%s' "$FILE_PATH" | grep -qE '/apps/server/' && printf '%s' "$CONTENT" | grep -qE "from[[:space:]]+['\"]socket\.io-client['\"]"; then
  echo "BLOCKED: 'socket.io-client' imported in apps/server. Use 'socket.io'." >&2
  exit 2
fi

# ── 5. OpenAI key in client code ───────────────────────────────
if printf '%s' "$FILE_PATH" | grep -qE '/apps/web/'; then
  if printf '%s' "$CONTENT" | grep -qE 'OPENAI_API_KEY|sk-[A-Za-z0-9]{20,}'; then
    echo "BLOCKED: OpenAI API key reference detected in client code." >&2
    echo "        OPENAI_API_KEY must NEVER appear in apps/web. Use server-side relay." >&2
    exit 2
  fi
fi

# ── 6. Hardcoded hex colors in tsx/ts (warning only) ───────────
if printf '%s' "$FILE_PATH" | grep -qE '\.(tsx|ts|jsx|js)$'; then
  if printf '%s' "$CONTENT" | grep -qE '#[0-9a-fA-F]{6}([^0-9a-fA-F]|$)' \
     && ! printf '%s' "$FILE_PATH" | grep -qE 'tailwind\.config\.|theme\.|tokens\.'; then
    echo "WARNING: hardcoded hex color in $FILE_PATH. Prefer Tailwind tokens (e.g., bg-zinc-900)." >&2
  fi
fi

# ── 7. NEXT_PUBLIC_-less env in client code ────────────────────
if printf '%s' "$FILE_PATH" | grep -qE '/apps/web/'; then
  # Look for process.env.X where X does not start with NEXT_PUBLIC_ or NODE_ENV
  if printf '%s' "$CONTENT" | python3 -c "
import sys, re
content = sys.stdin.read()
matches = re.findall(r'process\.env\.([A-Z_][A-Z0-9_]*)', content)
bad = [m for m in matches if not m.startswith('NEXT_PUBLIC_') and m not in ('NODE_ENV',)]
if bad:
    print(','.join(set(bad)))
" 2>/dev/null | grep -q .; then
    BAD=$(printf '%s' "$CONTENT" | python3 -c "
import sys, re
content = sys.stdin.read()
matches = re.findall(r'process\.env\.([A-Z_][A-Z0-9_]*)', content)
bad = [m for m in matches if not m.startswith('NEXT_PUBLIC_') and m not in ('NODE_ENV',)]
print(','.join(sorted(set(bad))))
" 2>/dev/null)
    echo "WARNING: non-public env vars referenced in client code: $BAD" >&2
    echo "         Client code can only access NEXT_PUBLIC_* vars. Server-only vars will be undefined at runtime." >&2
  fi
fi

# ── 8. console.log in server code (warning only) ───────────────
if printf '%s' "$FILE_PATH" | grep -qE '/apps/server/.*\.(ts|js)$'; then
  if printf '%s' "$CONTENT" | grep -qE 'console\.(log|warn|error)'; then
    echo "NOTE: console.* in server code ($FILE_PATH). Prefer structured logger (pino)." >&2
  fi
fi

exit 0
