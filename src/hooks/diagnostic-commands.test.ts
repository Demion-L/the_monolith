/** Diagnostics must not enrol a Mission; anything that writes, moves a ref or can run a program still must. */
import { describe, it, expect } from 'vitest';
import { classifyBashCommand } from './classify.js';

const action = (c: string): string => classifyBashCommand(c, { cwd: '/w', worktree: '/w' }).action;

describe('diagnostic commands', () => {
  it.each([
    'ps', 'ps -e', 'ps aux', 'ps -ef', 'ps -p 123 -o pid=,cmd=', 'ps -o pid,cmd --ppid 1', 'ps --format=pid', 'pgrep -af monolith',
    'ps aux | grep node', "ps aux | grep 'monolith ui'", 'ps -eo pid,cmd | grep -v "grep" | head -20',
    'grep "two words" AGENTS.md', "cat 'a file.txt'",
    'ls missing 2>/dev/null', 'ps -e >/dev/null', 'git status 1>/dev/null; ps', 'cat a 2>/dev/null | head', 'ls 2>/dev/null&&pwd',
    'git branch', 'git branch -a -vv', 'git branch --show-current', 'git remote -v', 'git stash list',
    'git ls-remote', 'git ls-remote origin', 'git ls-remote --tags origin',
  ])('reads: %s', (c) => expect(action(c)).toBe('read'));

  it.each([
    // `git fetch` moves refs, runs hooks and the configured transport.
    'git fetch', 'git fetch origin', 'git fetch --dry-run', 'git pull', 'git remote update', 'git remote prune origin',
    // the listing forms only
    'git branch new', 'git branch -d x', 'git branch -m a b', 'git branch --set-upstream-to=origin/main', 'git remote add o u',
    'git stash', 'git stash pop', 'git stash list --output=f',
    // transports and helpers that run programs
    'git ls-remote --upload-pack=x origin', "git ls-remote 'ext::sh -c id'", 'git ls-remote ../other', 'git ls-remote other-remote',
    // discarding is the only redirection
    'ps > out', 'ps >/dev/nullx', 'ps 2>/dev/null.log', 'ps >>/dev/null', 'ps > /tmp/x 2>/dev/null', 'ps >/dev/null>out', 'ps 2>errors',
    // `=` and quoting stay unanalysed elsewhere
    'FOO=1 ps', '=ps', 'ps =ls', 'ps "$(id)"', 'ps `id`', 'ls a=b', 'ps; rm x', 'ps | tee out', 'kill 1', 'pkill node',
    // flags that write, reached through an abbreviation, a second option or a glob that names them
    'file --comp -m m', 'file --c -m m', 'file -Cm./m', 'file -bCm/tmp/m',
    // A digit inside a short bundle: `tree -L1o out` writes `out`, `file -0C` compiles a magic file.
    'tree -L1o out', 'tree -L1oout', 'tree -L2R -H .', 'git status; tree -L1o out', 'file -0C -m m', 'file -k0C -m m', 'ls | file -0C -m m', 'find v -dele^zz', 'tree -^z .', 'tree -R -H . -L 1', 'tree -aR', 'find victim [-]delete', 'find . -[d]elete',
    'tree [-]o out', 'file [-]C', 'printf [-]v x y', 'git branch [-]d x',
    'printf "%s" x', "find . -name 'x' -delete", "rg 'x' --pre=sh",
  ])('needs a Mission: %s', (c) => expect(action(c)).toBe('implementation'));
});
