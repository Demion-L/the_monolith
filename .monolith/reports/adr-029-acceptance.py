"""ADR-029 integration acceptance on a throw-away clone: real CLI plan/apply, 48 Stories, BETA-020 open."""
#
# Run from a built checkout (`pnpm build`), Linux: python3 -I .monolith/reports/adr-029-acceptance.py
# Optional MONOLITH_OLD_CLI=<dist/cli/index.js of a build without ADR-029> adds the digest-compatibility check.
# Everything happens in a temporary clone without remotes; the repository is only read.
import hashlib, json, os, re, shutil, signal, subprocess, sys, tempfile, time

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OLD = os.environ.get('MONOLITH_OLD_CLI')
BASE = tempfile.mkdtemp(prefix='monolith-adr029-')
C = f'{BASE}/clone'
CLI = ['node', f'{WT}/dist/cli/index.js']
failed = []

def sh(args, cwd=C):
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True)
def git(*a):
    r = sh(['git', *a]); assert r.returncode == 0, (a, r.stderr); return r.stdout
def cli(*a): return sh([*CLI, *a])
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{info}]' if info else ''))
    if not ok: failed.append(name)
def read(p): return open(f'{C}/{p}', 'rb').read().decode()
def tree():
    out = {}
    for d, dirs, files in os.walk(C):
        if '.git' in dirs: dirs.remove('.git')
        for f in files:
            p = os.path.join(d, f); out[p[len(C):]] = hashlib.sha256(open(p, 'rb').read()).hexdigest()
    return out
def current():
    s = read('.monolith/memory/working/active.md')
    return re.search(r'## Current Story[\s\S]*?(?=\n(?:## |---))', s).group(0)
INDEX = '.monolith/memory/working/story-index.md'
HIST = '.monolith/memory/long-term/execution-history.md'
EVDIR = f'.monolith/memory/long-term/verification'

shutil.rmtree(C, ignore_errors=True)
subprocess.run(['git', 'clone', '-q', '--no-hardlinks', WT, C], check=True)
git('remote', 'remove', 'origin')
# Mission state lives in the git common directory and is not cloned: copy it (read-only source) into the isolated project
os.makedirs(f'{C}/.git/monolith', exist_ok=True)
common = subprocess.run(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], cwd=WT, capture_output=True, text=True, check=True).stdout.strip()
shutil.copy(f'{common}/monolith/state.json', f'{C}/.git/monolith/state.json')
src = json.loads(git('show', 'be054ec:.monolith/reports/memory-reconstruction-001-campaign.manifest.json'))
ids = [s['proposal']['story']['id'] for s in src['stories']]
check('manifest has 48 stories and none of them is BETA-020', len(ids) == 48 and 'BETA-020' not in ids)

# digest compatibility for existing ("none") proposals: old build and new build on the same files
for s in src['stories'][:5] if OLD else []:
    open(f'{BASE}/p.json', 'w').write(json.dumps(s['proposal']))
    a = json.loads(sh(['node', OLD, 'finalize', 'plan', '--proposal', f'{BASE}/p.json', '--json']).stdout)
    b = json.loads(cli('finalize', 'plan', '--proposal', f'{BASE}/p.json', '--json').stdout)
    check(f'"none" proposal {s["proposal"]["story"]["id"]}: same digest and status before and after ADR-029', a['digest'] == b['digest'] and a['status'] == b['status'], a['status'])

def record():
    out = []
    for cmd in (['node', f'{WT}/dist/cli/index.js', 'validate'], ['node', f'{WT}/dist/cli/index.js', 'governance', 'check']):
        before = set(os.listdir(f'{C}/{EVDIR}'))
        r = cli('evidence', 'run', '--', *cmd)
        new = sorted(set(os.listdir(f'{C}/{EVDIR}')) - before)
        assert r.returncode == 0 and len(new) == 1, r.stdout + r.stderr
        out.append(new[0][:-5])
    git('add', EVDIR); git('commit', '-qm', 'test evidence')
    return out
def manifest(integrity, governance, name):
    m = json.loads(json.dumps(src))
    for s in m['stories']: s['proposal']['expectedCurrentStory'] = {'preserve': 'BETA-020'}
    m['evidence'] = [{'kind': 'integrity', 'ids': [integrity], 'covers': ids}, {'kind': 'governance', 'ids': [governance], 'covers': ids}]
    p = f'{BASE}/{name}.json'; json.dump(m, open(p, 'w')); return p
def plan(m):
    r = cli('finalize', 'campaign', 'plan', '--manifest', m, '--json'); return r.returncode, json.loads(r.stdout)
def apply(m, d):
    r = cli('finalize', 'campaign', 'apply', '--manifest', m, '--approve', d, '--json'); return r.returncode, json.loads(r.stdout or '{}'), r.stderr

mf = manifest(*record(), 'm1')
section0 = current()
index0, hist0 = read(INDEX), read(HIST)
evd0 = {f: read(f'{EVDIR}/{f}') for f in os.listdir(f'{C}/{EVDIR}')}
check('BETA-020 is the active story before the campaign', '**Story:** BETA-020' in section0)

t0 = tree()
code, pl = plan(mf)
check('real plan: READY for all 48', code == 0 and pl['status'] == 'READY' and len(pl['stories']) == 48 and all(s['status'] == 'READY' for s in pl['stories']), pl['status'] + ' ' + ' | '.join(pl['blockers'][:3]))
if pl['status'] != 'READY': sys.exit(1)
check('plan wrote nothing', tree() == t0)
digest = pl['digest']

# unauthorised apply
code, r, _ = apply(mf, '0' * 64)
check('apply with a wrong digest is REFUSED and writes nothing', code == 2 and r['status'] == 'REFUSED' and tree() == t0)
r = cli('finalize', 'campaign', 'apply', '--manifest', mf)
check('apply without --approve is a usage error and writes nothing', r.returncode == 1 and tree() == t0)

# the active story changes between plan and apply
A = f'{C}/.monolith/memory/working/active.md'
orig = open(A, 'rb').read()
open(A, 'wb').write(orig.replace(b'**Story:** BETA-020', b'**Story:** BETA-021'))
t1 = tree(); code, r, _ = apply(mf, digest)
check('apply after the active story changed is REFUSED and writes nothing', code == 2 and r['status'] == 'REFUSED' and tree() == t1)
open(A, 'wb').write(orig)

# interrupted apply: SIGKILL once some stories are in the index
def recorded(): return [i for i in ids if re.search(rf'^### {re.escape(i)} — ', read(INDEX), re.M)]
p = subprocess.Popen([*CLI, 'finalize', 'campaign', 'apply', '--manifest', mf, '--approve', digest], cwd=C, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
LOCK = f'{C}/.monolith/memory/working/finalize.lock'
held = False
while p.poll() is None:
    if len(recorded()) >= 15 and os.path.exists(LOCK):
        os.killpg(p.pid, signal.SIGSTOP)
        if os.path.exists(LOCK): held = True; os.killpg(p.pid, signal.SIGKILL); break
        os.killpg(p.pid, signal.SIGCONT)
    time.sleep(0.001)
p.wait()
check('the process was killed while holding the finalization lock', held and os.path.exists(LOCK))
n = len(recorded())
check('apply was killed part-way', p.returncode == -9 and 0 < n < 48, f'exit {p.returncode}, {n} stories recorded')
check('Current Story intact after the kill', current() == section0)
left = git('status', '--porcelain', '--untracked-files=all')
print('  files left by the kill (non-capsule):', [l for l in left.splitlines() if '/phases/' not in l])

code, pl2 = plan(mf)
check('re-plan with the partial writes uncommitted fails closed', pl2['status'] == 'NOT_READY', (pl2['blockers'] or ['-'])[0][:200])

# recovery: commit the partial state, record evidence again, new manifest, new digest
lock = f'{C}/.monolith/memory/working/finalize.lock'
print('  finalize.lock left behind:', os.path.exists(lock))
git('add', '-A'); git('commit', '-qm', 'partial campaign state')
check('the stale lock is neither committed nor dirtying the tree', git('status', '--porcelain') == '' and 'finalize.lock' not in git('ls-files'))
mf2 = manifest(*record(), 'm2')
code, pl3 = plan(mf2)
done = [s for s in pl3['stories'] if s['status'] == 'ALREADY_FINALIZED']
check('after commit and fresh evidence: READY, finished stories skipped', pl3['status'] == 'READY' and 0 < len(done) < 48, f'{pl3["status"]}, {len(done)} already; ' + ' | '.join(pl3['blockers'][:3])[:400])
code, r, err = apply(mf2, digest)
check('the old approval does not carry over', r.get('status') == 'REFUSED')
code, r, err = apply(mf2, pl3['digest'])
check('recovery apply finalizes the rest', code == 0 and r.get('status') == 'FINALIZED' and len(r['finalized']) + len(r['already']) == 48, f'{r.get("status")} new={len(r.get("finalized", []))} skipped={len(r.get("already", []))} {r.get("failed", "")} {err[:300]}')

index1, hist1 = read(INDEX), read(HIST)
check('every story exactly once in story-index', all(len(re.findall(rf'^### {re.escape(i)} — ', index1, re.M)) == 1 for i in ids))
check('every story exactly once in execution-history', all(len(re.findall(rf'^## {re.escape(i)} — ', hist1, re.M)) == 1 for i in ids))
caps = [s['proposal']['story'] for s in src['stories']]
check('48 capsules exist with status COMPLETED', all('status: COMPLETED' in read(f'.monolith/memory/working/phases/{c["phase"]}/stories/{c["slug"]}.md') for c in caps))
def subsequence(old, new):
    it = iter(new.split('\n')); return all(l in it for l in old.rstrip('\n').split('\n'))
check('previous story-index lines preserved in order', subsequence(index0, index1))
check('previous execution-history is an untouched prefix', hist1.startswith(hist0.rstrip()))
check('earlier evidence records unchanged', all(read(f'{EVDIR}/{f}') == v for f, v in evd0.items()), f'{len(evd0)} records')
check('Current Story byte-identical to before the campaign', current() == section0)
check('BETA-020 was not finalized', not re.search(r'^### BETA-020 — ', index1, re.M) and not re.search(r'^## BETA-020 — ', hist1, re.M))

t2 = tree()
check('the dead process lock was reclaimed and released', not os.path.exists(lock))
code, r, _ = apply(mf2, pl3['digest'])
check('repeat apply: ALREADY_FINALIZED and writes nothing', code == 0 and r['status'] == 'ALREADY_FINALIZED' and tree() == t2)
for name in ('validate', 'governance check'):
    r = cli(*name.split()); print(f'  {name}: exit {r.returncode}; {r.stdout.strip().splitlines()[-1]}')
shutil.rmtree(BASE, ignore_errors=True)
print('\nRESULT:', 'ALL PASS' if not failed else f'{len(failed)} FAILED: {failed}')
sys.exit(1 if failed else 0)
