# Shared helpers. Every script works in a disposable repository on the home filesystem and stops only its own holders.
set -u
HERE=$(cd "$(dirname "$0")" && pwd -P)
ROOT=$(git -C "$HERE" rev-parse --show-toplevel)
NEW="$ROOT/dist"
FAILED=0
ok()   { echo "PASS  $1"; }
bad()  { echo "FAIL  $1"; FAILED=1; }
want() { case "$2" in *"$3"*) ok "$1" ;; *) bad "$1 — expected '$3' in: $(printf %s "$2" | head -c 300)" ;; esac; }
mkrepo() {
  R=$(mktemp -d "$HOME/.cache/monolith-acceptance-XXXXXX") || exit 1
  cd "$R" || exit 1
  git init -q -b main; git config user.email t@t; git config user.name t; : > a; git add a; git commit -qm i
  L="$R/.git/monolith/state.json.lock"
}
stop_holder() {
  pkill -9 -f "hold.mjs .*$R/.git"; wait "${H:-}" 2>/dev/null; sleep 0.3
  [ "$(pgrep -fc "hold.mjs .*$R/.git")" = 0 ] && ok "holder process is gone" || bad "holder still running"
}
wait_held() { for _ in $(seq 100); do grep -q held "$R/held" 2>/dev/null && return 0; sleep 0.1; done; bad "holder did not take the lock"; }
finish() { cd /; rm -rf "$R" "${TMPOLD:-}"; [ "$FAILED" = 0 ] && echo "RESULT pass" || echo "RESULT fail"; exit "$FAILED"; }
