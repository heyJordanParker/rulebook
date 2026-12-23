export type RuleSeverity = 'error' | 'warn' | 'ask' | 'shadow'

export type ListedRule = {
  readonly id: string
  readonly description: string
  readonly severity: RuleSeverity
  readonly metadata: Readonly<Record<string, unknown>>
}

export type RulebookCheck = {
  readonly path: string
  readonly session: string
  readonly task?: string
  readonly agentType?: string
  readonly tool?: string
  readonly rules: readonly ListedRule[]
}

export type RulebookCheckAnswer = { readonly rules: Readonly<Record<string, RuleSeverity | 'off'>> }

export type RulebookFinding = {
  readonly rule: string
  readonly line: number
  readonly level: 'error' | 'warning'
  readonly message: string
}

export type RulebookReport = {
  readonly path: string
  readonly findings: readonly RulebookFinding[]
  readonly failures: readonly { readonly rule: string; readonly reason: string }[]
}

export type RulebookResults =
  | { readonly status: 'idle' }
  | { readonly status: 'running'; readonly files: readonly string[] }
  | { readonly status: 'done'; readonly reports: readonly RulebookReport[]; readonly failures: readonly string[] }
  | { readonly status: 'failed'; readonly error: string }

declare module 'claude-code' {
  interface CmodInterfaces {
    'rulebook/Rules': {
      methods: { rules(folder: string): readonly ListedRule[] }
      events: { Check: RulebookCheck }
    }
    'rulebook/Results': {
      methods: { results(): RulebookResults }
      events: { Change: Record<string, never> }
    }
  }
}
