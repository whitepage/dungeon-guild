// The panel <-> worker contract.
export {}

export type HeroState = 'working' | 'monitoring' | 'waiting' | 'blocked' | 'done' | 'idle' | 'asleep'

/** A subagent the hero called in: it fights beside the hero as a familiar. */
export type Familiar = { id: string; role: string | null; task: string | null }

/** What git shows for a worktree today. */
export type Work = {
  /** Lines added and removed that are not committed yet, new files included. */
  open: number
  /** The same plus the lines of today's commits, so a commit does not make it drop. */
  lines: number
  /** Commits made in this worktree today (its reflog, so pulls do not count). */
  commits: number
  /** The newest of them. */
  commit: string | null
}

export type Hero = {
  /** paneKey for an agent, `bot:<name>` for a bot. */
  id: string
  kind: 'bot' | 'agent'
  name: string
  /** The worktree the agent works in. */
  where: string | null
  state: HeroState
  /** The tool it is using right now, which picks the monster it fights. */
  tool: string | null
  /** Short preview of the tool's input (a file, a command). */
  toolInput: string | null
  /** Changes with every tool call; null between calls. */
  call: string | null
  /** The worktree's folder when it is on this machine. */
  path: string | null
  /** Git numbers for that folder, or null when there are none (yet). */
  work: Work | null
  task: string | null
  /** First line of its last reply. */
  said: string | null
  /** Prompt text when it waits for you. */
  ask: string | null
  familiars: Familiar[]
  /** For "Open in Orca": the agent's pane, null for a bot. */
  paneKey: string | null
  environment: string | null
}

export type Party = {
  id: string
  name: string
  /** A bot's party is led by the bot; a project's party has no leader. */
  bot: boolean
  heroes: Hero[]
}

/** One hero passed work to another (a handoff), or wrote to it, from its own Orca session. */
export type Link = { from: string; to: string; kind: 'handoff' | 'message' }

export type GuildSnapshot = { at: number; parties: Party[]; links: Link[]; error: string | null }

export type SwitchOutcome = { ok: true } | { ok: false; error: string }

declare module 'orca' {
  interface PluginRequests {
    'guild.snapshot': { output: GuildSnapshot }
    'guild.switch': { input: { paneKey: string }; output: SwitchOutcome }
  }
}
