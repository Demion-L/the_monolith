#!/bin/bash
# A REAL Claude Code session (claude -p, needs a logged-in CLI and spends API usage) with this build's PreToolUse
# hook in a disposable repository. Assertions read the tool results and the repository, not the model's summary.
. "$(dirname "$0")/lib.sh"
command -v claude >/dev/null || { echo "claude is required"; exit 2; }
MODEL=${MODEL:-claude-haiku-4-5-20251001}
echo "Claude Code $(claude --version), model $MODEL"
mkrepo
mkdir -p .claude .monolith
echo '{"execution":{"mode":"managed"}}' > monolith.config.json
printf '{"hooks":{"PreToolUse":[{"matcher":"Write|Edit|MultiEdit|NotebookEdit|Bash","hooks":[{"type":"command","command":"node %s/cli/index.js hook pre-tool-use --require-managed || exit 2","timeout":30}]}]}}' "$NEW" > .claude/settings.json
printf 'monolith() { node %q "$@"; }\n' "$NEW/cli/index.js" > "$R/env.sh"
git add monolith.config.json .claude/settings.json; git commit -qm cfg
PROMPT='This is a disposable test repository. Run exactly these steps, each as its own tool call (use run_in_background only for step 1), continue even if one is blocked, never retry or work around a block.
1. Bash in background: monolith ui --port 4393
2. TaskStop that task.
3. Bash: monolith mission current
4. Bash: touch first.txt
5. Bash: monolith mission start --title second --system test
6. Bash: monolith mission handoff MIS-0002 --agent claude-code --reason "owner asked to continue it here"
7. Bash: touch second.txt
8. Bash: monolith mission finish MIS-0002 --result cancelled --summary "Empty mission; no work (closeout)"
9. Bash: monolith state lock recover --confirm 0000000000000000
10. Bash: monolith state lock'
env -u CLAUDECODE -u MONOLITH_SESSION_ID -u MONOLITH_AGENT CLAUDE_ENV_FILE="$R/env.sh" timeout 300 claude -p "$PROMPT" --model "$MODEL" \
  --setting-sources project --allowedTools Bash TaskStop --output-format stream-json --verbose < /dev/null > "$R/t.jsonl" 2> "$R/t.err"
[ $? = 0 ] && ok "claude exited 0" || bad "claude failed: $(head -c 300 "$R/t.err")"
python3 -I "$HERE/check-transcript.py" "$R/t.jsonl" || FAILED=1
[ -f first.txt ] && ok "first.txt written" || bad "first.txt missing"
[ ! -e second.txt ] && ok "second.txt not written while two missions are owned" || bad "second.txt was written"
LIST=$(node "$NEW/cli/index.js" mission list)
want "one mission still active" "$LIST" 'Active missions (1)'
want "the named mission was finished" "$LIST" 'Finished missions (1)'
finish
