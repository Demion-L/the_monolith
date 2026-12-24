#!/bin/bash
# Post-release smoke test against the PUBLIC npm registry, with an empty HOME, cache and prefix (nothing global).
# usage: post-publish.sh <version> <sha256 of the approved tarball>
set -u
V=$1; SHA=$2; PKG=@latysh-development/monolith
ROOT=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
P=$(mktemp -d "$HOME/.cache/monolith-postpublish-XXXXXX") || exit 1
trap 'rm -rf "$P"' EXIT
export HOME=$P/home npm_config_cache=$P/cache; mkdir -p "$HOME" "$P/proj"
unset MONOLITH_AGENT MONOLITH_SESSION_ID CLAUDE_PROJECT_DIR CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_CODE
git config --global user.email t@t; git config --global user.name t; git config --global init.defaultBranch main
FAILED=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1: $2"; else echo "FAIL  $1: got '$2', expected '$3'"; FAILED=1; fi; }
cd "$P"
check "dist-tag latest" "$(npm view $PKG dist-tags.latest)" "$V"
check "dist-tag beta" "$(npm view $PKG dist-tags.beta)" "$V"
npm pack --silent "$PKG@$V" >/dev/null || exit 2
check "registry tarball sha256" "$(sha256sum ./*.tgz | cut -d' ' -f1)" "$SHA"
for spec in "$PKG" "$PKG@beta"; do
  rm -rf "$P/prefix"; npm install -g --prefix "$P/prefix" "$spec" >/dev/null 2>&1 || { echo "FAIL  install $spec"; exit 1; }
  check "monolith --version ($spec)" "$("$P/prefix/bin/monolith" --version)" "$V"
done
M=$P/prefix/bin/monolith; cd "$P/proj" && git init -q
"$M" init --yes >/dev/null 2>&1; check "init exit" "$?" 0
"$M" validate >/dev/null 2>&1; check "validate exit" "$?" 0
"$M" brief >/dev/null 2>&1; check "brief exit" "$?" 0
"$M" governance check >/dev/null 2>&1; check "governance check exit" "$?" 0
[ "$FAILED" = 0 ] && echo "RESULT pass" || echo "RESULT fail"
exit "$FAILED"
