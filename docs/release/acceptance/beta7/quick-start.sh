#!/bin/bash
# Clean install of a tarball into an empty HOME and prefix, then every command of docs/guides/quick-start.md.
# usage: quick-start.sh <tarball>   (needs port 4173 free for `monolith ui`)
set -u
TGZ=$(readlink -f "$1")
P=$(mktemp -d "$HOME/.cache/monolith-quickstart-XXXXXX") || exit 1
UI=
trap '[ -n "$UI" ] && kill "$UI" 2>/dev/null; rm -rf "$P"' EXIT
export HOME=$P/home; mkdir -p "$HOME"
unset MONOLITH_AGENT MONOLITH_SESSION_ID CLAUDE_PROJECT_DIR CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_CODE
git config --global user.email t@t; git config --global user.name t; git config --global init.defaultBranch main
echo "tarball sha256: $(sha256sum "$TGZ" | cut -d' ' -f1)"
npm install -g --prefix "$P/prefix" "$TGZ" >/dev/null 2>&1 || exit 2
export PATH=$P/prefix/bin:$PATH
echo "monolith $(monolith --version) from $(command -v monolith)"
FAILED=0
run() { # run <expected rc> <command...>
  local want=$1; shift; local out rc; out=$("$@" 2>&1); rc=$?
  if [ "$rc" = "$want" ]; then echo "PASS  rc=$rc  $*"; else echo "FAIL  rc=$rc (expected $want)  $*"; printf '%s\n' "$out" | tail -8; FAILED=1; fi
}
mkdir "$P/my-project" && cd "$P/my-project" && git init -q
run 0 monolith init --yes
for f in .monolith AGENTS.md CLAUDE.md monolith.config.json .claude/settings.json; do [ -e "$f" ] || { echo "FAIL  init did not create $f"; FAILED=1; }; done
printf '{"name":"p","private":true,"scripts":{"test":"node -e 0"}}' > package.json
git add -A && git commit -qm "init monolith"
run 0 monolith validate
run 0 monolith brief
run 0 monolith mission start --title "First task" --system core --story S-1
run 0 monolith mission checkpoint MIS-0001 --summary "what is done, what remains"
run 0 monolith evidence run -- npm test
run 0 monolith evidence report --help
run 0 monolith governance check
run 0 monolith handover check
run 0 monolith mission finish MIS-0001 --result completed --summary "..."
run 0 monolith idea add --title "..." --description "..."
monolith ui >"$P/ui.log" 2>&1 & UI=$!
for _ in $(seq 50); do curl -sf http://127.0.0.1:4173/ >/dev/null && break; sleep 0.1; done
for u in / /api/dashboard /api/handover; do
  c=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:4173$u"); if [ "$c" = 200 ]; then echo "PASS  ui GET $u 200"; else echo "FAIL  ui GET $u $c: $(head -c 200 "$P/ui.log")"; FAILED=1; fi
done
kill "$UI"; wait "$UI" 2>/dev/null; UI=
[ "$FAILED" = 0 ] && echo "RESULT pass" || echo "RESULT fail"
exit "$FAILED"
