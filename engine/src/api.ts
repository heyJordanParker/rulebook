import type { SgNode } from '@ast-grep/napi'

export { references, type FoundReference, type ReferenceKind } from '@cmodjs/core/mod.js'

export type Severity = 'error' | 'warn' | 'ask' | 'shadow'

export type Runs = 'always' | 'manual'

export type FailurePolicy = 'fail' | 'ignore'

export type Call = {
  readonly tool: string
  readonly input: Readonly<Record<string, unknown>>
  readonly cwd: string
  readonly session?: string
  readonly agentType?: string
  readonly agentId?: string
  readonly transcriptPath?: string
}

export type { SgNode }

export type Document = { readonly text: string }

export type Command = {
  readonly lineNumber: number
  readonly program: string
  readonly args: readonly string[]
  readonly argv: readonly [string, ...string[]]
  readonly folder: string
  readonly input?: number
  readonly runner?: number
}

export type Shell = {
  readonly commands: readonly Command[]
  readonly reads: readonly string[]
  readonly writes: readonly string[]
  readonly fetches: readonly string[]
  readonly isFullyParsed: boolean
}

export type Node = SgNode | Command | Shell | Document

export type SourceCode = {
  readonly text: string
  readonly lines: readonly string[]
  readonly ast: SgNode | Shell | Document
}

export type Position = { readonly line: number; readonly column: number }

export type Problem = ({ readonly node: Node } | { readonly loc: { readonly start: Position; readonly end?: Position } }) & { readonly data?: Readonly<Record<string, string>> }

export type Context = {
  readonly root: string
  readonly filename: string
  readonly sourceCode: SourceCode
  readonly previous?: SourceCode
  readonly call?: Call
  report(problem: Problem): void
}

export type Visitors = {
  readonly Command?: (command: Command) => void | Promise<void>
  readonly [kind: string]: ((node: SgNode) => void | Promise<void>) | ((command: Command) => void | Promise<void>) | undefined
}

export type MatchCondition = {
  readonly name: string
  expression(context: Context): boolean
}

export type Rule = {
  readonly description: string
  readonly message?: string
  readonly fix?: string
  readonly files?: readonly string[]
  readonly roles?: readonly string[]
  readonly severity?: Severity
  readonly runs?: Runs
  readonly failurePolicy?: FailurePolicy
  readonly matchConditions?: readonly MatchCondition[]
  readonly metadata?: Readonly<Record<string, unknown>>
  create(context: Context): Visitors | Promise<Visitors>
}

export type RuleSettings = {
  readonly severity?: Severity | 'off'
  readonly runs?: Runs
  readonly failurePolicy?: FailurePolicy
  readonly files?: readonly string[]
  readonly timeout?: number
  readonly agent?: string
  readonly model?: string
  readonly effort?: string
  readonly threshold?: number
  readonly reason?: string
}

export type LinterName = 'bun' | 'mago' | 'stylelint' | 'ruff' | 'selene' | 'shellcheck' | 'pint' | 'sharp'

export type Config = {
  readonly extends?: readonly (string | Config)[]
  readonly plugins?: Readonly<Record<string, string>>
  readonly files?: readonly string[]
  readonly tests?: readonly string[]
  readonly timeout?: number
  readonly existingErrors?: 'error' | 'warn'
  readonly rules?: Readonly<Record<string, Severity | 'off' | RuleSettings>>
  readonly linters?: readonly LinterName[]
  readonly programs?: Readonly<Partial<Record<LinterName, readonly string[]>>>
  readonly messages?: Readonly<Record<string, { readonly tools?: readonly string[]; readonly folder?: string }>>
}

export function defineRule(rule: Rule): Rule {
  return rule
}

export function defineConfig(config: Config): Config {
  return config
}

export const recommended = defineConfig({
  files: [
    '**/{CLAUDE,Claude}.md',
    '**/{CLAUDE,Claude}.local.md',
    '**/{AGENTS,AGENT,AGENTS.override,GEMINI}.md',
    '**/.{claude,agents,amp,windsurf,gemini}/{rules,agents,commands,skills}/**/*.md',
    '**/.cursor/rules/**/*.{md,mdc}',
    '**/.clinerules/**/*.md',
    '.github/copilot-instructions.md',
    '.github/instructions/**/*.instructions.md',
    '{.cursorrules,.windsurfrules,.clinerules}',
  ],
  rules: { 'rulebook/imports': 'error', 'rulebook/broken-links': 'warn', 'rulebook/stale-references': 'warn', 'rulebook/toolchain-contradictions': 'warn', 'rulebook/duplicate-instructions': 'warn', 'rulebook/no-self-approval': 'error', 'rulebook/define-before-use': 'error' },
})
