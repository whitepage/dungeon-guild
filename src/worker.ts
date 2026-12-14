// Reads every agent through `orca worktree ps --json` (the rows Orca's sidebar draws from) and
// trims them to a guild of parties and heroes. The approach follows Office Tycoon for Orca (MIT).
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { Familiar, GuildSnapshot, Hero, HeroState, Link, Party, SwitchOutcome } from './protocol'

const CLI_CANDIDATES = [
  '/Applications/Orca.app/Contents/Resources/bin/orca',
  `${process.env.HOME ?? ''}/Applications/Orca.app/Contents/Resources/bin/orca`
]
const cliPath = (): string => CLI_CANDIDATES.find((p) => existsSync(p)) ?? 'orca'

type Row = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Runs the CLI with an argument array (never a shell) and parses its JSON answer. */
export function runCli(args: string[], timeout = 8000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(cliPath(), args, { timeout, maxBuffer: 32 * 1024 * 1024 }, (error, stdout) => {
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
  if (typeof input === 'string') return firstLine(input, 60)
  if (input && typeof input === 'object') {
    const o = input as Row
    return firstLine(str(o.file_path) ?? str(o.path) ?? str(o.command) ?? str(o.pattern) ?? str(o.url) ?? str(o.query), 60)
  }
  return null
}

function toHero(row: Row, where: string, environment: string | null): Hero {
  const wait = row.agentWait as Row | null
  return {
    id: String(row.paneKey ?? ''),
    kind: 'agent',
    name: str(row.conversationName) ?? str(row.displayName) ?? str(row.taskTitle) ?? where,
    where,
    state: heroState(row),
    tool: str(row.toolName),
    toolInput: toolInputOf(row),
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
      botSessions.set(bot, [...(botSessions.get(bot) ?? []), ...agents.map((a) => toHero(a, where, environment))])
      for (const a of agents) note(a, `bot:${bot}`)
      continue
    }
    if (agents.length === 0) continue
    const p = bot ? party(`bot:${bot}`, bot, true) : party(`repo:${str(w.repo) ?? '?'}`, str(w.repo) ?? '?', false)
    for (const a of agents) {
      const hero = toHero(a, where, environment)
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
  orca.panels.handle('guild.snapshot', async () => {
    try {
      last = toSnapshot(await runCli(['worktree', 'ps', '--agent-wait', '--json']), Date.now())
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
