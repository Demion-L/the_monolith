#!/bin/bash
# Clean install and upgrade from a PUBLISHED release to this build, with its own HOME and npm prefix (nothing global).
# Needs the npm registry and port 4791. usage: upgrade.sh [published version, default 0.2.0-beta.5]
set -u
ROOT=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
FROM=${1:-0.2.0-beta.5}
TO=$(node -p 'require(process.argv[1]).version' "$ROOT/package.json")
P=$(mktemp -d "$HOME/.cache/monolith-upgrade-XXXXXX") || exit 1
trap 'rm -rf "$P"' EXIT
mkdir -p "$P/home" "$P/prefix"
export HOME=$P/home
unset MONOLITH_AGENT MONOLITH_SESSION_ID CLAUDE_PROJECT_DIR CLAUDECODE
(cd "$P" && npm pack --silent "@latysh-development/monolith@$FROM" >/dev/null) || exit 2
npm install -g --prefix "$P/prefix" "$P"/*"$FROM".tgz >/dev/null 2>&1 || exit 2
M=$P/prefix/bin/monolith
FAILED=0
ok()   { echo "PASS  $1"; }
bad()  { echo "FAIL  $1"; FAILED=1; }
want() { case "$2" in *"$3"*) ok "$1" ;; *) bad "$1 — expected '$3' in: $(printf %s "$2" | head -c 400)" ;; esac; }
git config --global user.email t@t; git config --global user.name t; git config --global init.defaultBranch main

TGZ=$P/$(cd "$ROOT" && npm pack --silent --ignore-scripts --pack-destination "$P" | tail -1)
echo "$TO tarball: $(sha256sum "$TGZ" | cut -c1-16)"

echo "--- $FROM project"
want "starting version" "$($M --version)" "$FROM"
R=$P/proj; mkdir -p "$R" && cd "$R" && git init -q
want "$FROM init" "$($M init --yes 2>&1; echo rc=$?)" 'rc=0'
echo '<!-- user edit -->' >> AGENTS.md; echo user > user.txt
managed() { mkdir -p .claude; $1 hook print-config --managed --require-managed 2>/dev/null > .claude/settings.json; node -e 'const f="monolith.config.json",fs=require("fs"),c=JSON.parse(fs.readFileSync(f));c.execution={mode:"managed"};c.userKey="keep";fs.writeFileSync(f,JSON.stringify(c,null,2))'; }
managed $M; want "$FROM managed hooks configured" "$($M hook status)" 'configured'
git add -A; git commit -qm seed
$M idea add --title "kept idea" --description "d" >/dev/null || bad "idea add"
ID=$($M mission start --title "kept mission" --system s 2>&1 | grep -oE 'MIS-[0-9]+' | head -1)
want "$FROM checkpoint" "$($M mission checkpoint "$ID" --summary 'kept checkpoint' 2>&1; echo rc=$?)" 'rc=0'
want "$FROM evidence" "$($M evidence run -- true 2>&1; echo rc=$?)" 'rc=0'
snapshot() { { find . -type f -not -path './.git/*' | sort | xargs -d '\n' sha256sum; find .git/monolith -type f | sort | xargs -r sha256sum; } 2>/dev/null; }
snapshot > "$P/before"
MLIST=$($M mission list 2>&1); CLIST=$($M mission checkpoints "$ID" 2>&1); ILIST=$($M idea list 2>&1)

echo "--- upgrade to $TO"
npm install -g --prefix "$P/prefix" "$TGZ" >/dev/null 2>&1 || bad "npm install $TO"
want "upgraded version" "$($M --version)" "$TO"
snapshot > "$P/after-install"
cmp -s "$P/before" "$P/after-install" && ok "package upgrade changes no project file" || bad "project changed by install"
PREVIEW=$($M update 2>&1); echo "$PREVIEW" | tail -8
want "update --apply" "$($M update --apply 2>&1; echo rc=$?)" 'rc=0'
snapshot > "$P/after-update"
echo "changed by update --apply:"; diff "$P/before" "$P/after-update" | grep '^[<>]' | awk '{print $1,$3}'
[ "$($M mission list 2>&1)" = "$MLIST" ] && ok "Missions unchanged" || bad "mission list differs: $($M mission list 2>&1)"
[ "$($M mission checkpoints "$ID" 2>&1)" = "$CLIST" ] && ok "Checkpoints unchanged" || bad "checkpoints differ"
[ "$($M idea list 2>&1)" = "$ILIST" ] && ok "Ideas unchanged" || bad "ideas differ"
want "Evidence listed" "$($M evidence list 2>&1)" 'EVD-'
want "brief" "$($M brief 2>&1; echo rc=$?)" 'rc=0'
want "governance check" "$($M governance check 2>&1; echo rc=$?)" 'rc=0'

echo "--- hooks"
want "$FROM settings stay valid on $TO" "$($M hook status)" 'configured'
CMD=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(".claude/settings.json")).hooks.PreToolUse[0].hooks[0].command)')
OUT=$(printf '{"session_id":"s-new","cwd":"%s","hook_event_name":"PreToolUse","tool_name":"Write","tool_input":{"file_path":"%s/x.txt"}}' "$R" "$R" | PATH="$P/prefix/bin:$PATH" sh -c "$CMD" 2>&1; echo rc=$?)
echo "$OUT" | head -c 600; echo
want "old hook command runs the new CLI and enrols or names the conflict" "$OUT" 'MIS-'
echo "--- other working directories"
mkdir -p sub/deep
( cd sub/deep && want "version from subdirectory" "$($M --version)" "$TO" && $M mission list 2>&1 | head -3 )
( cd "$P/home" && echo "outside any project:" && $M mission list 2>&1 | head -3; echo "rc=$?"; find . -name state.json | head )

echo "--- Mission Control creates no Mission"
snapshot > "$P/pre-ui"
$M ui --port 4791 >"$P/ui.log" 2>&1 & UI=$!
for _ in $(seq 50); do curl -sf http://127.0.0.1:4791/ >/dev/null && break; sleep 0.1; done
want "ui serves" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4791/)" 200
curl -s -o /dev/null http://127.0.0.1:4791/api/dashboard
kill "$UI"; wait "$UI" 2>/dev/null
snapshot > "$P/post-ui"
cmp -s "$P/pre-ui" "$P/post-ui" && ok "ui wrote nothing" || bad "ui changed files"

echo "--- interrupted work resumes"
want "new checkpoint on the old Mission" "$($M mission checkpoint "$ID" --summary 'resumed after upgrade' 2>&1; echo rc=$?)" 'rc=0'
want "finish old Mission" "$($M mission finish "$ID" --result completed 2>&1; echo rc=$?)" 'rc=0'

echo "--- clean install of $TO"
npm install -g --prefix "$P/clean" "$TGZ" >/dev/null 2>&1 || bad "clean install"
C=$P/clean/bin/monolith; mkdir -p "$P/fresh" && cd "$P/fresh" && git init -q
want "version" "$($C --version)" "$TO"
want "init" "$($C init --yes 2>&1; echo rc=$?)" 'rc=0'
want "validate" "$($C validate 2>&1)" 'PASS'
managed() { mkdir -p .claude; $C hook print-config --managed --require-managed 2>/dev/null > .claude/settings.json; node -e 'const f="monolith.config.json",fs=require("fs"),c=JSON.parse(fs.readFileSync(f));c.execution={mode:"managed"};fs.writeFileSync(f,JSON.stringify(c,null,2))'; }
managed; want "managed hooks on a fresh project" "$($C hook status)" 'configured'
want "state lock diagnostics" "$($C state lock 2>&1)" 'lock:'
[ "$FAILED" = 0 ] && echo "RESULT pass" || echo "RESULT fail"
exit "$FAILED"
