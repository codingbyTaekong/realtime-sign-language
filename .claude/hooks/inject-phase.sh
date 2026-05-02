#!/bin/bash
# UserPromptSubmit hook.
# Injects current Phase status as additional context at the start of each user prompt.

PROJECT_ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
PHASE_FILE="$PROJECT_ROOT/docs/CURRENT_PHASE.md"

if [ -f "$PHASE_FILE" ]; then
  echo "<current-phase-status auto-injected-from=\"docs/CURRENT_PHASE.md\">"
  cat "$PHASE_FILE"
  echo ""
  echo "</current-phase-status>"
fi

exit 0
