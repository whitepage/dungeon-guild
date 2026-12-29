// Reads every agent through `orca worktree ps --json` (the rows Orca's sidebar draws from) and
// trims them to a guild of parties and heroes. The approach follows Office Tycoon for Orca (MIT).
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { posix, resolve, win32 } from 'node:path'
import type { Familiar, GuildSnapshot, Hero, HeroState, Link, Party, SwitchOutcome, Work } from './protocol'

/**
 * Where the Orca CLI may be, best guess first; the last entry is a bare name for PATH. The CLI ships
 * inside the app, next to the binary running this worker. On Linux it is called `orca-ide`, and a
 * plain `orca` there is GNOME's screen reader, so that name is never tried.
 */
export function cliCandidates(platform: NodeJS.Platform, execPath: string, home: string): string[] {
  if (platform === 'win32') {
    return [win32.join(win32.dirname(execPath), 'resources', 'bin', 'orca.exe'), 'orca.exe']
  }
  if (platform === 'linux') {
    return [
      posix.join(posix.dirname(execPath), 'resources', 'bin', 'orca-ide'),
      ...['Orca', 'orca-ide', 'orca'].map((dir) => `/opt/${dir}/resources/bin/orca-ide`),
      '/usr/bin/orca-ide',
      posix.join(home, '.local', 'bin', 'orca-ide'),
      'orca-ide'
    ]
  }
  return [
    '/Applications/Orca.app/Contents/Resources/bin/orca',
    posix.join(home, 'Applications/Orca.app/Contents/Resources/bin/orca'),
    'orca'
  ]
}
function cliPath(): string {
  const all = cliCandidates(process.platform, process.execPath, homedir())
  return all.slice(0, -1).find((p) => existsSync(p)) ?? all[all.length - 1]
}

/** On Windows the CLI is the app itself: it must not inherit "run as node", and it needs APPDATA. */
export function cliEnv(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): NodeJS.ProcessEnv {
  const out = { ...env }
  if (platform === 'win32') {
    delete out.ELECTRON_RUN_AS_NODE
    out.APPDATA ||= win32.join(home, 'AppData', 'Roaming')
  }
  return out
}

type Row = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Runs the CLI with an argument array (never a shell) and parses its JSON answer. */
export function runCli(args: string[], timeout = 8000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(cliPath(), args, { timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true, env: cliEnv(process.platform, process.env, homedir()) }, (error, stdout) => {
      if (error && !stdout) return reject(error)
      try {
        const parsed = JSON.parse(stdout) as { ok?: unknown; error?: { message?: unknown } }
        if (parsed?.ok === false) return reject(new Error(str(parsed.error?.message) ?? 'the Orca CLI refused'))
        resolve(parsed)
      } catch (parseError) {
        reject(error ?? parseError)
      }
    })
  })
}

export function heroState(row: Row): HeroState {
  const state = row.state
  if (state === 'blocked' || state === 'done') return state
  const wait = row.agentWait
  if (wait && typeof wait === 'object' && typeof (wait as Row).source === 'string') return 'waiting'
  if (state === 'working') {
    if ((row.activity as Row | null)?.status === 'failed') return 'blocked'
    return row.workingMode === 'monitoring' ? 'monitoring' : 'working'
  }
  if (state === 'waiting') return 'waiting'
  return 'idle'
}

function familiarsOf(row: Row): Familiar[] {
  if (Array.isArray(row.children)) {
    return (row.children as Row[])
      .filter((c) => (c.kind === 'agent' || c.kind === 'workflow') && c.membership !== 'settled')
      .map((c) => ({ id: String(c.providerId ?? c.id ?? ''), role: str(c.agentType) ?? str(c.name), task: str(c.description) }))
  }
  const subs = Array.isArray(row.subagents) ? (row.subagents as Row[]) : []
  return subs.map((s) => ({ id: String(s.id ?? ''), role: str(s.agentType), task: str(s.description) }))
}

const firstLine = (text: string | null, max = 90): string | null => {
  const line = text?.split('\n').map((l) => l.trim()).find(Boolean) ?? null
  return line && line.length > max ? `${line.slice(0, max - 1)}…` : line
}

function toolInputOf(row: Row): string | null {
  const input = row.toolInput
  // a long path keeps its end: the file's name says more than where the disk is mounted
  if (typeof input === 'string') return /^\S{61,}$/.test(input.trim()) && /[/\\]/.test(input) && !input.includes('://') ? `…${input.trim().slice(-59)}` : firstLine(input, 60)
  if (input && typeof input === 'object') {
    const o = input as Row
    const file = str(o.file_path) ?? str(o.path)
    if (file) return file.length > 60 ? `…${file.slice(-59)}` : file
    return firstLine(str(o.command) ?? str(o.pattern) ?? str(o.url) ?? str(o.query), 60)
  }
  return null
}

/** Tells one tool call from the next: a digest of the tool and its whole input, or null between calls. */
export function callOf(row: Row): string | null {
  const tool = str(row.toolName)
  if (!tool) return null
  return createHash('sha1').update(`${tool}\n${JSON.stringify(row.toolInput ?? null)}`).digest('hex').slice(0, 12)
}

/** The folder to read git in: only one on this machine, never an SSH target's or a paired server's. */
export function localPathOf(w: Row): string | null {
  const environment = str((w.environment as Row | null)?.id)
  if (environment && environment !== 'local') return null
  const host = str(w.hostId)
  return host && host !== 'local' ? null : str(w.path)
}

function toHero(row: Row, where: string, environment: string | null, path: string | null = null): Hero {
  const wait = row.agentWait as Row | null
  return {
    id: String(row.paneKey ?? ''),
    kind: 'agent',
    name: str(row.conversationName) ?? str(row.displayName) ?? str(row.taskTitle) ?? where,
    where,
    state: heroState(row),
    tool: str(row.toolName),
    toolInput: toolInputOf(row),
    call: callOf(row),
    path,
    work: null,
    task: firstLine(str(row.taskTitle) ?? str(row.prompt)),
    said: firstLine(str(row.lastAssistantMessage)),
    ask: wait ? firstLine(str(wait.reason) ?? str(wait.prompt)) : null,
    familiars: familiarsOf(row),
    paneKey: str(row.paneKey),
    environment
  }
}

const URGENCY: HeroState[] = ['blocked', 'waiting', 'working', 'monitoring', 'done', 'idle', 'asleep']
const mostUrgent = (states: HeroState[]): HeroState =>
  states.reduce<HeroState>((a, b) => (URGENCY.indexOf(b) < URGENCY.indexOf(a) ? b : a), 'asleep')
const BUSY = new Set<HeroState>(['working', 'monitoring', 'waiting', 'blocked'])

/** Which bot a worktree belongs to: its own `bot`, else its parent's, up the chain. */
function botOf(w: Row, byId: Map<string, Row>, depth = 0): string | null {
  const own = str(w.bot)
  if (own) return own
  const parent = str(w.parentWorktreeId)
  const up = parent ? byId.get(parent) : undefined
  return up && depth < 16 ? botOf(up, byId, depth + 1) : null
}

// A message one Orca session sends another starts with this header:
// `──── From: ORCA_SESSION_ID:<id> (orca_session_id:<id>) (handoff) ────`
const FROM_HEADER = /From:\s*ORCA_SESSION_ID:([0-9a-f-]{8,})([^\n]*)/gi

/** The sessions a row's prompt says it heard from, with whether it was a handoff. */
export function sendersOf(prompt: string | null): { session: string; handoff: boolean }[] {
  if (!prompt) return []
  return [...prompt.matchAll(FROM_HEADER)].map((m) => ({ session: m[1].toLowerCase(), handoff: /\(handoff\)/i.test(m[2] ?? '') }))
}

export function toSnapshot(raw: unknown, at: number): GuildSnapshot {
  const rows = ((raw as { result?: { worktrees?: unknown } } | null)?.result?.worktrees ?? []) as Row[]
  const worktrees = Array.isArray(rows) ? rows.filter((w) => w && w.isArchived !== true) : []
  const byId = new Map(worktrees.map((w) => [String(w.worktreeId ?? ''), w]))
  const parties = new Map<string, Party>()
  const party = (id: string, name: string, bot: boolean): Party => {
    let p = parties.get(id)
    if (!p) parties.set(id, (p = { id, name, bot, heroes: [] }))
    return p
  }
  const botSessions = new Map<string, Hero[]>()
  // which hero each Orca session is, and who each session heard from
  const heroOfSession = new Map<string, string>()
  const heard: { to: string; from: string; handoff: boolean }[] = []
  const note = (a: Row, heroId: string) => {
    const session = str(a.orcaSessionId)?.toLowerCase()
    if (session) heroOfSession.set(session, heroId)
    for (const s of sendersOf(str(a.prompt))) heard.push({ to: heroId, from: s.session, handoff: s.handoff })
  }

  for (const w of worktrees) {
    const environment = (w.environment as Row | null)?.id === 'local' ? null : str((w.environment as Row | null)?.id)
    const where = str(w.displayName) ?? str(w.branch)?.replace(/^refs\/heads\//, '') ?? str(w.repo) ?? '?'
    const agents = Array.isArray(w.agents) ? (w.agents as Row[]).filter((a) => !a.parentPaneKey) : []
    const bot = botOf(w, byId)
    if (w.botHome === true && bot) {
      party(`bot:${bot}`, bot, true)
      botSessions.set(bot, [...(botSessions.get(bot) ?? []), ...agents.map((a) => toHero(a, where, environment, localPathOf(w)))])
      for (const a of agents) note(a, `bot:${bot}`)
      continue
    }
    if (agents.length === 0) continue
    const p = bot ? party(`bot:${bot}`, bot, true) : party(`repo:${str(w.repo) ?? '?'}`, str(w.repo) ?? '?', false)
    for (const a of agents) {
      const hero = toHero(a, where, environment, localPathOf(w))
      p.heroes.push(hero)
      note(a, hero.id)
    }
  }

  // each bot leads its party: one hero whose state is its own chats', or on watch over its desks
  for (const p of parties.values()) {
    if (!p.bot) continue
    const sessions = botSessions.get(p.name) ?? []
    const own = sessions.length ? mostUrgent(sessions.map((s) => s.state)) : 'asleep'
    const deskBusy = p.heroes.some((h) => BUSY.has(h.state))
    const state: HeroState = BUSY.has(own) ? own : deskBusy ? 'monitoring' : own
    const lead = sessions.find((s) => s.state === own) ?? sessions[0]
    p.heroes.unshift({
      id: `bot:${p.name}`,
      kind: 'bot',
      name: p.name,
      where: null,
      state,
      tool: lead?.tool ?? null,
      call: lead?.call ?? null,
      path: lead?.path ?? null,
      work: null,
      toolInput: lead?.toolInput ?? null,
      task: lead?.task ?? null,
      said: lead?.said ?? null,
      ask: lead?.ask ?? null,
      familiars: sessions.flatMap((s) => s.familiars),
      paneKey: lead?.paneKey ?? null,
      environment: lead?.environment ?? null
    })
  }

  const list = [...parties.values()].sort(
    (a, b) => Number(b.bot) - Number(a.bot) || a.name.localeCompare(b.name)
  )
  const links = new Map<string, Link>()
  for (const h of heard) {
    const from = heroOfSession.get(h.from)
    if (!from || from === h.to) continue
    const key = [from, h.to].sort().join('|')
    const kind = h.handoff || links.get(key)?.kind === 'handoff' ? 'handoff' : 'message'
    links.set(key, { from, to: h.to, kind })
  }
  return { at, parties: list, links: [...links.values()], error: null }
}

export function worktreeOfPane(paneKey: string, raw: unknown): string | null {
  const rows = ((raw as { result?: { worktrees?: unknown } } | null)?.result?.worktrees ?? []) as Row[]
  for (const w of Array.isArray(rows) ? rows : []) {
    const agents = Array.isArray(w.agents) ? (w.agents as Row[]) : []
    if (agents.some((a) => a.paneKey === paneKey)) return str(w.worktreeId)
  }
  return null
}

// ---- real work: what git says changed in each worktree ---------------------------------------
// Read-only. No optional locks, so it never gets in the way of an agent's own git commands, and no
// fsmonitor, external diff or textconv, so a repository's config cannot start programs of its own.
const GIT_SAFE = ['--no-optional-locks', '-c', 'core.fsmonitor=false']
type GitRun = (cwd: string, args: string[]) => Promise<string>
const runGit: GitRun = (cwd, args) =>
  new Promise((done, reject) => {
    execFile('git', [...GIT_SAFE, '-C', cwd, ...args], { timeout: 5000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' } }, (error, stdout) =>
      error ? reject(error) : done(stdout)
    )
  })

/** Lines added plus removed in every `--shortstat` summary of a git answer. */
export function linesOf(text: string): number {
  let n = 0
  for (const m of text.matchAll(/(\d+) (?:insertion|deletion)s?\([+-]\)/g)) n += Number(m[1])
  return n
}

/**
 * Today's commits from the worktree's own reflog, so a pull or a checkout never counts. An amend
 * adds no commit. `hash` names the newest one.
 */
export function commitsOf(reflog: string, since: number): { commits: number; lines: number; hash: string | null } {
  let commits = 0
  let lines = 0
  let hash: string | null = null
  for (const part of reflog.split('\x01').slice(1)) {
    const [head] = part.split('\n')
    const [when, id, subject] = head.split('\t')
    const at = Number(/@\{(\d+)/.exec(when)?.[1] ?? 0) * 1000
    if (at < since || !/^commit(?: \((?:initial|merge)\))?:/.test(subject ?? '')) continue
    commits++
    lines += linesOf(part.slice(head.length))
    hash ??= id
  }
  return { commits, lines, hash }
}

const NEW_FILES_MAX = 300
const NEW_FILE_BYTES = 512 * 1024
const newFileLines = new Map<string, { key: string; lines: number }>()
/** Lines in files git does not track yet: a diff leaves them out, though agents write many. */
async function untrackedLines(path: string, list: string): Promise<number> {
  let n = 0
  for (const name of list.split('\0').filter(Boolean).slice(0, NEW_FILES_MAX)) {
    const file = resolve(path, name)
    try {
      const info = await stat(file)
      if (!info.isFile() || info.size > NEW_FILE_BYTES) continue
      const key = `${info.mtimeMs}|${info.size}`
      let seen = newFileLines.get(file)
      if (seen?.key !== key) {
        const data = await readFile(file)
        let lines = 0
        if (!data.includes(0)) for (const byte of data) if (byte === 10) lines++
        if (newFileLines.size > 5000) newFileLines.clear()
        newFileLines.set(file, (seen = { key, lines }))
      }
      n += seen.lines
    } catch {
      // gone again, or unreadable
    }
  }
  return n
}

/** What git shows for one worktree: lines not committed yet, and today's commits. */
export async function readWork(path: string, now = new Date(), run: GitRun = runGit): Promise<Work> {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const [diff, news, log] = await Promise.all([
    run(path, ['diff', 'HEAD', '--shortstat', '--no-ext-diff', '--no-textconv']),
    run(path, ['ls-files', '--others', '--exclude-standard', '-z', '--full-name', ':/']).then(async (list) => {
      if (!list) return 0
      const root = (await run(path, ['rev-parse', '--show-toplevel'])).trim()
      return untrackedLines(root, list)
    }),
    run(path, ['log', '-g', '-n', '100', '--date=unix', '--format=%x01%gd%x09%H%x09%gs', '--shortstat', '--no-ext-diff', '--no-textconv', 'HEAD'])
  ])
  const today = commitsOf(log, midnight)
  const open = linesOf(diff) + news
  return { open, lines: open + today.lines, commits: today.commits, commit: today.hash }
}

const WORK_EVERY_MS = 5000
const IDLE_WORK_EVERY_MS = 30000
/** Keeps each worktree's git numbers fresh in the background, so a slow repository never holds up a snapshot. */
export function workTracker(read: (path: string) => Promise<Work> = readWork, clock: () => number = Date.now) {
  const known = new Map<string, { work: Work | null; at: number; busy: boolean }>()
  let running = 0
  const refresh = async (path: string, slot: { work: Work | null; at: number; busy: boolean }) => {
    slot.busy = true
    running++
    try {
      slot.work = await read(path)
    } catch {
      slot.work = null // not a repository, no commit yet, or no git
    }
    slot.at = clock()
    slot.busy = false
    running--
  }
  return (heroes: Hero[]): void => {
    const paths = new Map<string, boolean>()
    for (const h of heroes) if (h.path) paths.set(h.path, paths.get(h.path) === true || h.state === 'working')
    for (const path of known.keys()) if (!paths.has(path)) known.delete(path)
    // the longest unread first, four at a time
    const due = [...paths].filter(([path, busy]) => {
      const slot = known.get(path)
      return !slot || (!slot.busy && clock() - slot.at >= (busy ? WORK_EVERY_MS : IDLE_WORK_EVERY_MS))
    }).sort((a, b) => (known.get(a[0])?.at ?? 0) - (known.get(b[0])?.at ?? 0))
    for (const [path] of due) {
      if (running >= 4) break
      let slot = known.get(path)
      if (!slot) known.set(path, (slot = { work: null, at: 0, busy: false }))
      void refresh(path, slot)
    }
    for (const h of heroes) h.work = (h.path && known.get(h.path)?.work) || null
  }
}

/** Error codes the panel translates. */
const FOLDER_NOTE = 'folder_workspace'

async function switchTo(input: unknown): Promise<SwitchOutcome> {
  const paneKey = str((input as { paneKey?: unknown } | null)?.paneKey)
  if (!paneKey || paneKey.length > 512) return { ok: false, error: 'no pane key' }
  try {
    if (!paneKey.startsWith('structured-agent-session-')) {
      const terminals = ((await runCli(['terminal', 'list', '--json'])) as { result?: { terminals?: Row[] } })?.result?.terminals ?? []
      const match = terminals.find((t) => `${String(t.tabId ?? '')}:${String(t.leafId ?? '')}` === paneKey)
      const handle = str(match?.handle)
      if (handle) {
        await runCli(['terminal', 'switch', '--terminal', handle, '--json'])
        return { ok: true }
      }
    }
    const id = worktreeOfPane(paneKey, await runCli(['worktree', 'ps', '--json']))
    if (!id) return { ok: false, error: 'agent_gone' }
    // The Orca CLI cannot activate folder workspaces yet.
    if (id.startsWith('folder:')) return { ok: false, error: FOLDER_NOTE }
    await runCli(['worktree', 'activate', '--worktree', `id:${id}`, '--json'])
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/folder workspace/i.test(message)) return { ok: false, error: FOLDER_NOTE }
    return { ok: false, error: message }
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  let last: GuildSnapshot = { at: 0, parties: [], links: [], error: null }
  const addWork = workTracker()
  orca.panels.handle('guild.snapshot', async () => {
    try {
      last = toSnapshot(await runCli(['worktree', 'ps', '--agent-wait', '--json']), Date.now())
      addWork(last.parties.flatMap((p) => p.heroes))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`worktree ps failed: ${message}`)
      last = { ...last, error: message }
    }
    return last
  })
  orca.panels.handle('guild.switch', async (input) => {
    const outcome = await switchTo(input)
    if (!outcome.ok) orca.log(`open in Orca failed: ${outcome.error}`)
    return outcome
  })
}
