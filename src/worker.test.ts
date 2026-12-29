import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { callOf, cliCandidates, cliEnv, commitsOf, linesOf, localPathOf, readWork, toSnapshot, workTracker } from './worker.ts'

test('finds the CLI beside the app on each system, and never the Linux screen reader', () => {
  assert.equal(cliCandidates('win32', 'C:\\Apps\\Orca\\Orca.exe', 'C:\\Users\\a')[0], 'C:\\Apps\\Orca\\resources\\bin\\orca.exe')
  const linux = cliCandidates('linux', '/tmp/.mount_x/orca-ide', '/home/a')
  assert.equal(linux[0], '/tmp/.mount_x/resources/bin/orca-ide')
  assert.ok(linux.every((p) => p.endsWith('orca-ide')))
  assert.equal(cliCandidates('darwin', '/x', '/Users/a')[1], '/Users/a/Applications/Orca.app/Contents/Resources/bin/orca')
})

test('fixes the CLI environment on Windows only', () => {
  assert.deepEqual(cliEnv('win32', { ELECTRON_RUN_AS_NODE: '1' }, 'C:\\Users\\a'), { APPDATA: 'C:\\Users\\a\\AppData\\Roaming' })
  assert.deepEqual(cliEnv('linux', { ELECTRON_RUN_AS_NODE: '1' }, '/home/a'), { ELECTRON_RUN_AS_NODE: '1' })
})

test('a call changes with the tool or any part of its input', () => {
  const long = 'x'.repeat(200)
  const a = callOf({ toolName: 'Bash', toolInput: `${long}1` })
  assert.notEqual(a, callOf({ toolName: 'Bash', toolInput: `${long}2` }))
  assert.equal(a, callOf({ toolName: 'Bash', toolInput: `${long}1` }))
  assert.equal(callOf({ toolInput: 'x' }), null)
})

test('reads git only in folders on this machine', () => {
  assert.equal(localPathOf({ path: '/a', hostId: 'local' }), '/a')
  assert.equal(localPathOf({ path: '/a' }), '/a')
  assert.equal(localPathOf({ path: '/a', hostId: 'ssh:x' }), null)
  assert.equal(localPathOf({ path: '/a', environment: { id: 'vm' } }), null)
})

test('counts lines and commits, not amends, pulls or yesterday', () => {
  assert.equal(linesOf(' 2 files changed, 10 insertions(+), 1 deletion(-)'), 11)
  const log = '\x01HEAD@{200}\tc3\tpull: Fast-forward\n\n 1 file changed, 900 insertions(+)\n' +
    '\x01HEAD@{190}\tc2\tcommit (amend): two\n\n 1 file changed, 5 insertions(+)\n' +
    '\x01HEAD@{180}\tc1\tcommit: one\n\n 1 file changed, 5 insertions(+)\n\x01HEAD@{50}\tc0\tcommit: old\n'
  assert.deepEqual(commitsOf(log, 100_000), { commits: 1, lines: 5, hash: 'c1' })
})

test('reads a real repository, before and after a commit', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'guild-'))
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args])
  try {
    git('init', '-q')
    await assert.rejects(readWork(dir))
    writeFileSync(join(dir, 'a.txt'), 'one\ntwo\n')
    git('add', '.')
    git('commit', '-qm', 'first')
    writeFileSync(join(dir, 'a.txt'), 'one\nTWO\n')
    writeFileSync(join(dir, 'new file.txt'), '1\n2\n3\n')
    const before = await readWork(dir)
    assert.deepEqual([before.open, before.lines, before.commits], [5, 7, 1])
    git('add', '.')
    git('commit', '-qm', 'second')
    const after = await readWork(dir)
    assert.deepEqual([after.open, after.lines, after.commits], [0, 7, 2])
    assert.notEqual(after.commit, before.commit)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the tracker answers at once and fills the numbers in later', async () => {
  let now = 1000
  let reads = 0
  const work = { open: 1, lines: 2, commits: 0, commit: null }
  const track = workTracker(async () => (reads++, work), () => now)
  const heroes = () => toSnapshot({ result: { worktrees: [{ worktreeId: 'w', repo: 'r', path: '/p', hostId: 'local', agents: [{ paneKey: 'a', state: 'working' }, { paneKey: 'b', state: 'idle' }] }] } }, 1).parties.flatMap((p) => p.heroes)
  const first = heroes()
  track(first)
  assert.equal(first[0].work, null)
  await new Promise((r) => setImmediate(r))
  const second = heroes()
  track(second)
  assert.deepEqual(second.map((h) => h.work), [work, work])
  assert.equal(reads, 1)
  now += 5000
  track(heroes())
  assert.equal(reads, 2)
})
