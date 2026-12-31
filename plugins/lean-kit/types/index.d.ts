export type UltraMode = 'on' | 'off'

export type UsageSnapshot = {
  fiveHour?: number
  sevenDay?: number
  /** The context window's fill, as a whole percentage. */
  context?: number
  /** The input tokens the last response was answered over. */
  contextTokens?: number
}

export type AgentContext = {
  /** The prompt the subagent's last model request sent, in tokens. */
  tokens: number
  /** The prompt its first request sent: past the advisory size it is a fork, judged by growth. */
  first: number
  /** Whether it was told to finish at its next commit. */
  told: boolean
  /** Whether it changed a file or committed yet, or was told once to start (see START_BY). */
  started?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'lean-kit': {
      /** Each subagent's context, by agent id, for the session (a resumed agent keeps its own). */
      agentContext: Record<string, AgentContext>
      /** Each subagent's type, by agent id, a workflow's too. */
      agentTypes: Record<string, string>
      /** This session's barrier refusals as barrier-log lines, newest last (at most 500). */
      barrierLines: string[]
      /** When the last `git push` of the session ended (in a background command: started), in ms; null before the first. */
      lastPush: number | null
      /** The main loop's model request in flight, as `turnId:index`; null before the first. */
      mainStep: string | null
      mode: UltraMode | null
      needsFullRules: boolean
      needsLeadRules: boolean
      needsProgressRules: boolean
      /** The context size when the last handover note was shown; null when none since start or compaction. */
      noteAt: number | null
      /** Whether the session has had a prompt or command yet. */
      prompted: boolean
      sharedMode: UltraMode | null | 'unread'
      /** The context size past the handover mark, owed to the model on the next prompt. */
      sizeDue: string | null
      usage: UsageSnapshot | null
      /** The main loop's step (`mainStep`) whose call of each all-tools agent type was refused, by type. */
      wideRefused: Record<string, string>
    }
  }
}
