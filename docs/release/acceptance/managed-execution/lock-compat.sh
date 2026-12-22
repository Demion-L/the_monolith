#!/bin/bash
# Lock format v:2 (previous builds) against v:3 (this build), with real processes of both builds.
# usage: lock-compat.sh [ref of the previous build | path to an installed dist/, default c329535]
. "$(dirname "$0")/lib.sh"
SRC=${1:-c329535}
if [ -d "$SRC" ]; then OLD=$(cd "$SRC" && pwd -P); else
  TMPOLD=$(mktemp -d "$HOME/.cache/monolith-oldbuild-XXXXXX")
  git -C "$ROOT" archive "$SRC" dist package.json | tar -x -C "$TMPOLD" || exit 2
  ln -s "$ROOT/node_modules" "$TMPOLD/node_modules"; OLD="$TMPOLD/dist"
fi
echo "previous build: $SRC"
mkrepo
N="node $NEW/cli/index.js"; O="node $OLD/cli/index.js"
$N mission start --title seed --system s >/dev/null
want "previous build reads state written by this build" "$($O mission list 2>&1)" 'seed'
hold() { : > "$R/held"; node "$HERE/hold.mjs" "$1" "$L" > "$R/held" & H=$!; wait_held; }

echo "--- live holder of each format"
hold "$NEW"
want "this build writes v:3" "$(cat "$L")" '"v":3'
want "previous build does not take a live v:3 lock" "$($O mission start --title no1 --system s 2>&1)" 'Timed out'
stop_holder
echo "--- dead v:3 holder, same boot"
want "previous build still only waits (documented limitation)" "$($O mission start --title no2 --system s 2>&1)" 'Timed out'
[ -f "$L" ] && ok "previous build left the v:3 lock in place" || bad "previous build removed a v:3 lock"
want "this build recovers it" "$($N mission start --title by-new --system s 2>&1)" 'Started mission'
hold "$OLD"
want "previous build writes v:2" "$(cat "$L")" '"v":2'
want "this build does not take a live v:2 lock" "$($N mission start --title no3 --system s 2>&1)" 'Timed out'
stop_holder
echo "--- dead v:2 holder, same boot"
want "this build recovers it" "$($N mission start --title after-old --system s 2>&1)" 'Started mission'

echo "--- both builds writing concurrently"
pids=()
for i in 1 2 3 4; do
  $N mission start --title "cn$i" --system s >/dev/null 2>"$R/n$i.err" & pids+=($!)
  $O mission start --title "co$i" --system s >/dev/null 2>"$R/o$i.err" & pids+=($!)
done
rc=0; for p in "${pids[@]}"; do wait "$p" || rc=1; done
[ "$rc" = 0 ] && ok "all eight writers succeeded" || bad "a writer failed: $(cat "$R"/*.err | head -c 300)"
want "no update lost (seed + by-new + after-old + 8)" "$($N mission list)" 'Active missions (11)'
finish
