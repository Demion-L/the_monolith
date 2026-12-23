#!/bin/bash
# MCP and campaign finalization against an INSTALLED tarball, in a throw-away project with its own HOME.
# usage: mcp-and-campaign.sh <path to the installed `monolith` binary>   (needs port 4792, curl, git)
# The campaign approval here is synthetic: it approves a plan of this throw-away project only.
set -u
M=$(readlink -f "$1"); M="node $M"
P=$(mktemp -d "$HOME/.cache/monolith-beta7-XXXXXX") || exit 1
SRV=
trap '[ -n "$SRV" ] && kill "$SRV" 2>/dev/null; rm -rf "$P"' EXIT
export HOME=$P/home; mkdir -p "$HOME" "$P/proj"
unset MONOLITH_AGENT MONOLITH_SESSION_ID CLAUDE_PROJECT_DIR CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_CODE
git config --global user.email t@t; git config --global user.name t; git config --global init.defaultBranch main
FAILED=0
ok()   { echo "PASS  $1"; }
bad()  { echo "FAIL  $1"; FAILED=1; }
want() { case "$2" in *"$3"*) ok "$1" ;; *) bad "$1 — expected '$3' in: $(printf %s "$2" | head -c 900)" ;; esac; }
cd "$P/proj" && git init -q && $M init --yes >/dev/null 2>&1 || exit 2
git add -A; git commit -qm seed
echo "version under test: $($M --version)"

echo "--- MCP"
export MONOLITH_TRANSPORT_TOKEN=0123456789abcdef0123456789abcdef
$M transport init >/dev/null 2>&1
URL=http://127.0.0.1:4792/mcp
serve() { $M transport serve --port 4792 "$@" >"$P/serve.log" 2>&1 & SRV=$!; for _ in $(seq 50); do curl -s -o /dev/null "$URL" && break; sleep 0.1; done; }
stop()  { kill "$SRV"; wait "$SRV" 2>/dev/null; SRV=; }
rpc()   { curl -s -X POST "$URL" -H 'content-type: application/json' -H "authorization: Bearer $MONOLITH_TRANSPORT_TOKEN" -d "$1"; }
count() { rpc '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node -e 'console.log(JSON.parse(require("fs").readFileSync(0)).result.tools.length)'; }
serve
want "401 without token" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $URL -d '{}')" 401
want "401 with a wrong token" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $URL -H 'authorization: Bearer nope' -d '{}')" 401
want "24 tools" "$(count)" 24
want "read project status" "$(rpc '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_project_status","arguments":{}}}')" '"result"'
want "create_todo" "$(rpc '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"create_todo","arguments":{"title":"acceptance todo","description":"d","operationId":"beta7-acceptance-1","priority":"low","todoType":"docs"}}}')" 'IDEA-001'
want "list_todos shows it" "$(rpc '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"list_todos","arguments":{}}}')" 'acceptance todo'
want "CLI sees the same record" "$($M idea list 2>&1)" 'acceptance todo'
stop; serve --read-only
want "21 tools with --read-only" "$(count)" 21
want "create_todo refused with --read-only" "$(rpc '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"create_todo","arguments":{"title":"x","description":"d","operationId":"beta7-acceptance-2","priority":"low","todoType":"docs"}}}')" 'error'
stop

echo "--- campaign finalization"
git add -A; git commit -qm transport
mis() { $M mission start --title "$1" --system s 2>&1 | grep -oE 'MIS-[0-9]+' | head -1; }
A=$(mis work-a); $M mission finish "$A" --result completed >/dev/null
B=$(mis work-b); $M mission finish "$B" --result completed >/dev/null
git add -A; git commit -qm missions
$M evidence run -- true >/dev/null 2>&1; $M evidence run -- $M governance check >/dev/null 2>&1
node -e '
const [a,b]=process.argv.slice(1);
const story=(id)=>({schemaVersion:1,story:{id,title:"Story "+id,phase:"phase-1",phaseHeading:"Phase 1 — Test",slug:"story-"+id.toLowerCase(),date:new Date().toISOString().slice(0,10)},expectedCurrentStory:"none",work:{objective:"o",implementationSummary:"i",filesChanged:["a.ts"],tests:"t",keyDecisions:"k",adrs:[],lessons:"none"},summary:"Built "+id+".",keyOutputs:["src"],history:{phaseName:"1 — Test",decision:"d",build:"PASS"}});
require("fs").writeFileSync("manifest.json",JSON.stringify({schemaVersion:1,campaign:{id:"C-1",title:"acceptance"},stories:[{proposal:story("A-1"),missions:[a]},{proposal:story("B-1"),dependsOn:["A-1"],missions:[b]}],evidence:[{kind:"integrity",ids:["EVD-0001"],covers:["A-1","B-1"]},{kind:"governance",ids:["EVD-0002"],covers:["A-1","B-1"]}]}))' "$A" "$B"
mv manifest.json "$P/manifest.json"
index() { sha256sum .monolith/memory/working/story-index.md; }
BEFORE=$(index)
PLAN=$($M finalize campaign plan --manifest "$P/manifest.json" 2>&1); echo "$PLAN" | head -30
want "plan is READY" "$PLAN" 'READY'
[ "$(index)" = "$BEFORE" ] && ok "plan wrote nothing" || bad "plan changed the index"
want "apply without approval refused" "$($M finalize campaign apply --manifest "$P/manifest.json" 2>&1; echo rc=$?)" 'approve'
OUT=$($M finalize campaign apply --manifest "$P/manifest.json" --approve 0000000000000000000000000000000000000000000000000000000000000000 2>&1; echo rc=$?)
case "$OUT" in *rc=0*) bad "wrong digest accepted" ;; *) ok "wrong digest refused" ;; esac
[ "$(index)" = "$BEFORE" ] && ok "refused applies wrote nothing" || bad "index changed by a refused apply"
D=$(echo "$PLAN" | grep -oE '[0-9a-f]{64}' | tail -1)
want "apply with the plan digest" "$($M finalize campaign apply --manifest "$P/manifest.json" --approve "$D" 2>&1; echo rc=$?)" 'rc=0'
want "both stories in the index" "$(cat .monolith/memory/working/story-index.md)" 'B-1'
AFTER=$(index)
AGAIN=$($M finalize campaign apply --manifest "$P/manifest.json" --approve "$D" 2>&1; echo rc=$?); echo "$AGAIN" | tail -8
[ "$(index)" = "$AFTER" ] && ok "repeat changes nothing" || bad "repeat changed the index"
echo "lines naming A-1:"; grep -n "A-1" .monolith/memory/working/story-index.md
[ "$(grep -c "^### A-1 " .monolith/memory/working/story-index.md)" = 1 ] && ok "one index entry per story" || bad "duplicate or missing entry"
[ "$FAILED" = 0 ] && echo "RESULT pass" || echo "RESULT fail"
exit "$FAILED"
