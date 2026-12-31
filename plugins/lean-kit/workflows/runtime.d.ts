// Types for the globals the Claude Code workflow runtime gives a workflow script.
// Written from the workflow-authoring reference (Claude Code 2.1.295); not an official declaration file.
// The scripts stay plain JavaScript (the runtime parses no TypeScript); `// @ts-check` + JSDoc type-check them.

type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** A JSON Schema for structured agent output; the root must be an object. */
type ObjectSchema = {
  type: 'object'
  properties: Record<string, unknown>
  required?: string[]
  [key: string]: unknown
}

type AgentOptions = {
  /** Display label in /workflows. */
  label?: string
  /** Progress group; use inside pipeline()/parallel() stages instead of the global phase(). */
  phase?: string
  /** With a schema the agent returns the validated object instead of its final text. */
  schema?: ObjectSchema
  model?: 'opus' | 'sonnet' | 'haiku' | 'fable' | (string & {})
  effort?: Effort
  /** Fresh git worktree per agent: only for agents that edit files in parallel. */
  isolation?: 'worktree'
  /** A custom subagent type, e.g. 'lean-kit:skeptic'. */
  agentType?: string
  /** Stall window in milliseconds before the agent is restarted. */
  stallMs?: number
}

/** Spawns a subagent. Resolves to null when the agent was skipped or died on an API error. */
declare function agent(prompt: string, opts?: AgentOptions): Promise<any>

/** Runs thunks concurrently and waits for all (a barrier). A thunk that throws resolves to null. */
declare function parallel<T>(thunks: ReadonlyArray<() => Promise<T>>): Promise<Array<T | null>>

/** Runs each item through all stages with no barrier between stages. A stage that throws drops that item to null. */
declare function pipeline(
  items: readonly any[],
  ...stages: Array<(prev: any, item: any, index: number) => unknown>
): Promise<any[]>

/** Starts a progress group; later agent() calls without opts.phase belong to it. */
declare function phase(title: string): void

/** A narrator line above the progress tree. */
declare function log(message: string): void

/** Runs a saved workflow (by name) or a script file inline, one nesting level only. */
declare function workflow(nameOrRef: string | { scriptPath: string }, args?: unknown): Promise<any>

/** The Workflow tool's `args` input, verbatim; undefined when none was given. */
declare const args: any

/** The turn's token target from a "+500k" directive; total is null when none was set. */
declare const budget: { total: number | null; spent(): number; remaining(): number }
