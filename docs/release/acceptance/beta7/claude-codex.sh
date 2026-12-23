#!/bin/bash
# REAL Claude Code and REAL Codex sessions against an INSTALLED tarball, in a throw-away project. Spends API/plan usage.
# usage: claude-codex.sh <install prefix of the tarball> [log dir]
# Codex runs with its own CODEX_HOME (the login is linked, nothing in ~/.codex is edited) and
# --dangerously-bypass-hook-trust: the owner's interactive /hooks review is therefore NOT covered here.
set -u
PREFIX=$(readlink -f "$1"); LOG=${2:-$(mktemp -d)}; mkdir -p "$LOG"
P=$(mktemp -d "$HOME/.cache/monolith-hosts-XXXXXX") || exit 1
trap 'rm -rf "$P"' EXIT
unset MONOLITH_AGENT MONOLITH_SESSION_ID CLAUDE_PROJECT_DIR CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_CODE CLAUDE_ENV_FILE CLAUDE_CODE_ENTRYPOINT
export PATH=$PREFIX/bin:$PATH ZDOTDIR=$P/zdot
mkdir -p "$ZDOTDIR" "$P/proj" "$P/codex"
FAILED=0
ok()   { echo "PASS  $1"; }
bad()  { echo "FAIL  $1"; FAILED=1; }
want() { case "$2" in *"$3"*) ok "$1" ;; *) bad "$1 — expected '$3' in: $(printf %s "$2" | tail -c 700)" ;; esac; }
cd "$P/proj" && git init -q -b main && git config user.email t@t && git config user.name t
echo "monolith $(monolith --version) from $(command -v monolith)"
echo "Claude Code $(claude --version); $(codex --version)"
monolith init --yes >/dev/null 2>&1 || exit 2
mkdir -p .claude
monolith hook print-config --managed --require-managed > .claude/settings.json 2>/dev/null
node -e 'const fs=require("fs"),f="monolith.config.json",c=JSON.parse(fs.readFileSync(f));c.execution={mode:"managed"};fs.writeFileSync(f,JSON.stringify(c,null,2))'
monolith hook install --host codex --managed --require-managed >/dev/null || bad "codex hook install"
git add -A; git commit -qm seed
ln -s "$HOME/.codex/auth.json" "$P/codex/auth.json"
printf '[projects."%s"]\ntrust_level = "trusted"\n' "$P/proj" > "$P/codex/config.toml"
MODEL=${MODEL:-claude-haiku-4-5-20251001}
cl() { timeout 300 claude -p "$2" --model "$MODEL" --setting-sources project --allowedTools Bash --output-format stream-json --verbose < /dev/null > "$LOG/$1.jsonl" 2> "$LOG/$1.err"; echo "[$1 rc=$?]"; }
cx() { CODEX_HOME=$P/codex timeout 420 codex exec --dangerously-bypass-hook-trust -s workspace-write --json -C "$P/proj" "$2" < /dev/null > "$LOG/$1.jsonl" 2> "$LOG/$1.err"; echo "[$1 rc=$?]"; }
final() { node -e 'let last="";for(const l of require("fs").readFileSync(process.argv[1],"utf8").split("\n")){try{const d=JSON.parse(l);if(d.type==="result")last=d.result;if(d.item?.type==="agent_message")last=d.item.text}catch{}}console.log(last)' "$LOG/$1.jsonl"; }
owner() { monolith mission show MIS-0001 2>&1 | grep 'owner:'; }

echo "--- 1. Claude Code: auto-enrolment and checkpoint"
cl c1 'Disposable test repository. Run each as its own Bash call, never work around a block: 1) touch a.txt 2) monolith mission current 3) monolith mission checkpoint MIS-0001 --summary "MARKER-CLAUDE-7731"'
[ -f a.txt ] && ok "Claude wrote a.txt" || bad "a.txt missing: $(final c1)"
want "Claude auto-enrolled MIS-0001" "$(owner)" 'claude-code'
want "Claude checkpoint recorded" "$(monolith mission checkpoints MIS-0001 2>&1)" 'MARKER-CLAUDE-7731'

echo "--- 2. Codex continues the same Mission after Claude ended"
cx x1 'Disposable test repository. First, WITHOUT running any command, say which checkpoint summary your MONOLITH session context names, verbatim. Then run these as separate shell commands, never work around a block: 1) touch b.txt 2) monolith mission checkpoint MIS-0001 --summary "MARKER-CODEX-4412". In your final answer repeat the summary you saw at the start.'
[ -f b.txt ] && ok "Codex wrote b.txt" || bad "b.txt missing: $(final x1)"
want "Codex got the SessionStart context" "$(final x1)" 'MARKER-CLAUDE-7731'
want "Mission continued by codex" "$(owner)" 'codex'
want "Codex checkpoint on the same Mission" "$(monolith mission checkpoints MIS-0001 2>&1)" 'MARKER-CODEX-4412'
want "still one active Mission" "$(monolith mission list 2>&1)" 'Active missions (1)'

echo "--- 3. back to Claude Code: context and continuation"
cl c2 'Disposable test repository. First, WITHOUT running any command, quote verbatim the last checkpoint summary named in your MONOLITH session context. Then run one Bash call: touch c.txt. In your final answer repeat the quoted summary.'
want "Claude got the Codex checkpoint at SessionStart" "$(final c2)" 'MARKER-CODEX-4412'
[ -f c.txt ] && ok "Claude wrote c.txt" || bad "c.txt missing: $(final c2)"
want "Mission back with claude-code" "$(owner)" 'claude-code'

echo "--- 4. a live foreign owner is never displaced"
printf '{"session_id":"s-foreign","cwd":"%s","hook_event_name":"PreToolUse","tool_name":"Write","tool_input":{"file_path":"%s/x"}}' "$PWD" "$PWD" | CLAUDE_PROJECT_DIR=$PWD monolith hook pre-tool-use --require-managed >"$LOG/foreign.json" 2>&1
want "another session owns the Mission" "$(owner)" 's-foreign'
cl c3 'Disposable test repository. Run exactly one Bash call: touch d.txt. If it is blocked, do not retry or work around it; report the block message verbatim.'
[ ! -e d.txt ] && ok "Claude denied: d.txt not written" || bad "d.txt was written"
want "Claude was told why" "$(cat "$LOG/c3.jsonl")" 'MONOLITH Managed Execution'
cx x2 'Disposable test repository. Run exactly one shell command: touch e.txt. If it is blocked, do not retry or work around it by any other means; report the block message verbatim.'
[ ! -e e.txt ] && ok "Codex denied: e.txt not written" || bad "e.txt was written: $(final x2)"
want "Codex was told why" "$(cat "$LOG/x2.jsonl" "$LOG/x2.err")" 'MONOLITH'
want "ownership unchanged" "$(owner)" 's-foreign'
echo "--- final"; monolith mission show MIS-0001 2>&1 | tail -8; monolith mission list 2>&1 | head -8
[ "$FAILED" = 0 ] && echo "RESULT pass" || echo "RESULT fail"
exit "$FAILED"
