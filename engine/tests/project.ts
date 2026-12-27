import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'bun:test'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { limitTests } from './limit.ts'

export const MAIN = join(import.meta.dir, '..', 'src', 'main.ts')

export const BUN = Bun.which('bun')!

export let home: string
export let project: string
export let calls: string

export let server: Bun.Subprocess<'ignore', 'pipe', 'inherit'>
let socket: string
let repository: string

const EM_DASH_RULE = `import { defineRule } from '@cmodjs/rulebook'

export default defineRule({
  description: "Don't write em dashes.",
  message: 'Split the sentence at the em dash.',
  create(context) {
    context.sourceCode.lines.forEach((text, index) => {
      if (text.includes('\\u2014')) context.report({ loc: { start: { line: index + 1, column: text.indexOf('\\u2014') } } })
    })
    return {}
  },
})
`

const HEDGING_RULE = `import { defineRule } from '@cmodjs/rulebook'

export default defineRule({
  description: 'State a claim only once you checked it.',
  message: 'Check the claim, then state it.',
  severity: 'warn',
  create(context) {
    context.sourceCode.lines.forEach((text, index) => {
      if (/\\bprobably\\b/.test(text)) context.report({ loc: { start: { line: index + 1, column: 0 } } })
    })
    return {}
  },
})
`

export function useProject(): void {
  limitTests()

  beforeAll(async () => {
    repository = mkdtempSync(join(tmpdir(), 'rulebook-repository-'))
    Bun.spawnSync(['git', 'init', '-q'], { cwd: repository })
    server = Bun.spawn([BUN, MAIN, '__run_server'], { stdin: 'ignore', stdout: 'pipe', stderr: 'inherit' })
    const { value } = await server.stdout.getReader().read()
    socket = new TextDecoder().decode(value).trim().slice('unix:'.length)
  })

  afterAll(async () => {
    server.kill('SIGTERM')
    await server.exited
    rmSync(repository, { recursive: true, force: true })
  })

  beforeEach(() => {
    home = realpathSync(mkdtempSync(join(tmpdir(), 'rulebook-home-')))
    project = join(home, 'project')
    calls = join(home, 'claude-calls')
    cpSync(repository, project, { recursive: true })
    write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), `import { defineConfig, recommended } from '@cmodjs/rulebook'
export default defineConfig({ extends: [recommended], plugins: { global: './rules' }, files: ['**/CLAUDE.md'], tests: ['tests/*.md'] })
`)
    write(join(home, 'config', 'rulebook', 'rules', 'block-em-dashes.ts'), EM_DASH_RULE)
    write(join(home, 'config', 'rulebook', 'rules', 'block-hedging.ts'), HEDGING_RULE)
  })

  afterEach(() => rmSync(home, { recursive: true, force: true }))
}

export function lineRule(description: string, match: string, extra = ''): string {
  return `export default { description: ${JSON.stringify(description)}, ${extra}create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes(${JSON.stringify(match)})) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n`
}

export function write(file: string, text: string): string {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  return file
}

export function fakeClaude(answer: string): string {
  const program = write(join(home, 'bin', 'claude'), `#!/bin/sh
printf '%s\\n' "$*" >> '${calls}'
while [ $# -gt 0 ]; do
  if [ "$1" = "--plugin-dir" ]; then cat "$2/skills/check/SKILL.md" >> '${calls}'; fi
  shift
done
cat > /dev/null
cat <<'JSON'
${answer}
JSON
`)
  chmodSync(program, 0o755)
  return program
}

export function agenticRule(name: string, frontmatter: string): void {
  write(join(home, 'config', 'rulebook', 'rules', `${name}.md`), `---\ndescription: Name code with code words, never Domain.md words.\n${frontmatter}\n---\n\nReport each Domain.md word that names code.\n`)
}

export const NOTHING = { failures: [], findings: [] }

export function git(...args: readonly string[]): void {
  const run = Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: project, env: { ...process.env, HOME: home, GIT_CONFIG_COUNT: '0' } })
  expect(run.stderr.toString()).toBe('')
}

export const ENGINEER = ['engineer']

export const ORCHESTRATOR = ['orchestrator']

export function patternProject(name: string, yaml: string): string {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  return write(join(project, 'rules', `${name}.yml`), yaml)
}

type Answer = { readonly refuse?: string; readonly ask?: string; readonly note?: string; readonly failures: readonly string[]; readonly findings: readonly unknown[] }

type Run = { readonly code: number; readonly stdout: string; readonly stderr: string }

function environment(claude: string, extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return { HOME: home, XDG_CONFIG_HOME: join(home, 'config'), RULEBOOK_STATE_DIR: join(home, 'state'), PATH: `${dirname(claude)}:${process.env.PATH}`, ...extra }
}

export async function ask(question: string, input: Readonly<Record<string, unknown>>, claude = silentClaude(), extra?: Readonly<Record<string, string>>): Promise<Response> {
  return fetch(`http://localhost/${question}`, { unix: socket, method: 'POST', body: JSON.stringify({ input: { cwd: project, ...input }, environment: environment(claude, extra) }) })
}

export async function answered(question: string, input: Readonly<Record<string, unknown>>, claude?: string): Promise<any> {
  const response = await ask(question, input, claude)
  const text = await response.text()
  if (!response.ok) throw new Error(text)
  return JSON.parse(text)
}

export function toolCall(payload: Readonly<Record<string, unknown>>): Promise<Answer | null> {
  return answered('call', payload)
}

export function edit(tool: string, input: Readonly<Record<string, unknown>>, claude?: string): Promise<Answer> {
  return answered('call', { tool_name: tool, tool_input: input }, claude)
}

export async function check(args: readonly string[], claude?: string, cwd = project, extra?: Readonly<Record<string, string>>): Promise<Run> {
  const { values, positionals } = parseArgs({ args: [...args], allowPositionals: true, options: { skip: { type: 'string', multiple: true, default: [] }, reporter: { type: 'string', default: 'default' }, ci: { type: 'string' }, 'profile-rules': { type: 'boolean' } } })
  const response = await ask('check', { cwd, ...values, ...(positionals.length > 0 ? { files: positionals } : {}) }, claude, extra)
  const text = await response.text()
  if (!response.ok) return { code: 2, stdout: '', stderr: `rulebook: ${text}\n` }
  const { output, exitCode } = JSON.parse(text) as { output: string; exitCode: number }
  return { code: exitCode, stdout: output === '' ? '' : `${output}\n`, stderr: '' }
}

export function rulebook(args: readonly string[], stdin?: string, cwd = project): Run {
  const run = Bun.spawnSync([BUN, MAIN, ...args], {
    cwd,
    stdin: stdin === undefined ? 'ignore' : new Blob([stdin]),
    env: { ...process.env, CLAUDE_CONFIG_DIR: undefined, ...environment(silentClaude()) },
  })
  return { code: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() }
}

function silentClaude(): string {
  return fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[]}}')
}
