# Managed Execution and State Keeper acceptance runs

Real processes and disposable repositories under `~/.cache`; nothing touches the repository's own `.git/monolith`.
Each script asserts its expectations and exits non-zero on failure, so record a run with `monolith evidence run -- <script>`.
Build first (`pnpm build`): the scripts exercise `dist/`.

| Script | What it is | What it is not |
|---|---|---|
| `reboot-bwrap.sh` | lock recovery with a fake `boot_id` and a second PID namespace (bubblewrap, Linux) | a physical reboot |
| `lock-compat.sh [ref or dist]` | this build against a previous one, `v:2`/`v:3`, including concurrent writers | a test of macOS, Windows or network filesystems |
| `claude-code.sh` | a real `claude -p` session under the PreToolUse hook (uses API; `MODEL` overrides) | a test of other hosts or of interactive sessions |
