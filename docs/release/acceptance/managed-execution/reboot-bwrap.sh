#!/bin/bash
# State Keeper lock after a SIMULATED reboot (bwrap bind-mounts a fake boot_id; the machine is not rebooted)
# and across a real second PID namespace. usage: reboot-bwrap.sh [ref of the previous build, default c329535]
. "$(dirname "$0")/lib.sh"
command -v bwrap >/dev/null || { echo "bwrap is required"; exit 2; }
REF=${1:-c329535}
TMPOLD=$(mktemp -d "$HOME/.cache/monolith-oldbuild-XXXXXX")
git -C "$ROOT" archive "$REF" dist package.json | tar -x -C "$TMPOLD" || exit 2
ln -s "$ROOT/node_modules" "$TMPOLD/node_modules"
OLD="$TMPOLD/dist"
mkrepo
M="node $NEW/cli/index.js"
echo "filesystem: $(findmnt -no FSTYPE -T "$R")"
$M mission start --title kept --system s >/dev/null
echo 11111111-2222-3333-4444-555555555555 > "$R/fakeboot"
hold() { local d="$1"; shift; : > "$R/held"; bwrap --dev-bind / / "$@" --die-with-parent node "$HERE/hold.mjs" "$d" "$L" > "$R/held" & H=$!; wait_held; }
token() { $M state lock --json | node -pe 'JSON.parse(require("fs").readFileSync(0)).lock.token'; }

echo "--- lock of this build (v:3), other boot, holder killed"
hold "$NEW" --ro-bind "$R/fakeboot" /proc/sys/kernel/random/boot_id
want "record is v:3" "$(cat "$L")" '"v":3'
stop_holder
want "diagnostics say rebooted" "$($M state lock)" 'dead (rebooted)'
want "next writer recovers by itself" "$($M mission start --title after-reboot --system s 2>&1)" 'Started mission'

echo "--- lock of the previous build (v:2), other boot, holder killed"
hold "$OLD" --ro-bind "$R/fakeboot" /proc/sys/kernel/random/boot_id
want "record is v:2" "$(cat "$L")" '"v":2'
stop_holder
want "writer refuses it" "$($M mission start --title refused --system s 2>&1)" 'boot-mismatch'
want "owner recovers it by token" "$($M state lock recover --confirm "$(token)" 2>&1)" 'Removed'
want "writer works again" "$($M mission start --title recovered --system s 2>&1)" 'Started mission'

echo "--- real other PID namespace, holder ALIVE"
hold "$NEW" --unshare-pid --proc /proc
want "diagnostics say pidns-mismatch" "$($M state lock)" 'pidns-mismatch'
want "writer refuses a lock it cannot judge" "$($M mission start --title refused2 --system s 2>&1)" 'pidns-mismatch'
stop_holder
want "owner recovers it after the holder is gone" "$($M state lock recover --confirm "$(token)" 2>&1)" 'Removed'

echo "--- missions preserved"
LIST=$($M mission list)
want "three missions kept" "$LIST" 'Active missions (3)'
for t in kept after-reboot recovered; do want "mission '$t'" "$LIST" "$t"; done
finish
