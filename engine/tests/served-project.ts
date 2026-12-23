import { afterEach, beforeEach, expect } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { stopBiome } from './linter-project.ts'

export const MAIN = join(import.meta.dir, '..', 'src', 'main.ts')
export const ASK = join(import.meta.dir, 'ask.ts')
export const EM_DASH = String.fromCharCode(0x2014)

export const EM_DASH_RULE = `import { defineRule } from '@cmodjs/rulebook'

export default defineRule({
  description: "Don't write em dashes.",
  message: 'Split the sentence at the em dash.',
  create: (context) => {
    context.sourceCode.lines.forEach((text, index) => { if (text.includes('${EM_DASH}')) context.report({ loc: { start: { line: index + 1, column: 0 } } }) })
    return {}
  },
})
`

const HEDGING_RULE = `import { defineRule } from '@cmodjs/rulebook'

export default defineRule({
  description: 'State a claim only once you checked it.',
  message: 'Check the claim, then state it.',
  severity: 'warn',
  create: (context) => {
    context.sourceCode.lines.forEach((text, index) => { if (/\\bprobably\\b/.test(text)) context.report({ loc: { start: { line: index + 1, column: 0 } } }) })
    return {}
  },
})
`

export const NPM_RUN_RULE = "export default { description: 'Run just, never npm run.', create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes('npm run')) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n"

export let home: string
export let project: string
export let environment: Record<string, string>
export let server: { readonly pid: number; readonly socket: string; stop(): Promise<void> }

export function useServer(): void {
  beforeEach(async () => {
    home = realpathSync(mkdtempSync('/tmp/rulebook-serve-'))
    project = join(home, 'project')
    mkdirSync(project)
    Bun.spawnSync(['git', 'init', '-q'], { cwd: project })
    write(join(home, 'config', 'rulebook', 'rulebook.config.ts'), "export default { plugins: { global: './rules' }, files: ['**/CLAUDE.md'] }\n")
    write(join(home, 'config', 'rulebook', 'rules', 'block-em-dashes.ts'), EM_DASH_RULE)
    write(join(home, 'config', 'rulebook', 'rules', 'block-hedging.ts'), HEDGING_RULE)
    environment = { ...(process.env as Record<string, string>), HOME: home, XDG_CONFIG_HOME: join(home, 'config'), RULEBOOK_STATE_DIR: join(home, 'state') }
    delete environment.CLAUDE_CONFIG_DIR
    delete environment.XDG_DATA_HOME
    server = await served()
  })

  afterEach(async () => {
    await server.stop()
    stopBiome(home)
    rmSync(home, { recursive: true, force: true })
  })
}

export function write(file: string, text: string): string {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  return file
}

export async function restartServer(): Promise<void> {
  await server.stop()
  server = await served()
}

async function served() {
  const child = Bun.spawn([process.execPath, MAIN, '__run_server'], { cwd: home, env: environment, stdout: 'pipe', stderr: 'inherit' })
  const { value } = await child.stdout.getReader().read()
  const address = new TextDecoder().decode(value).trim()
  expect(address).toMatch(/^unix:\/.+\.sock$/)
  return {
    pid: child.pid,
    socket: address.slice('unix:'.length),
    stop: async () => {
      child.kill('SIGTERM')
      await child.exited
    },
  }
}

export async function ask(question: string, input: unknown): Promise<{ readonly status: number; readonly answer: unknown }> {
  const response = await fetch(`http://localhost/${question}`, { unix: server.socket, method: 'POST', body: JSON.stringify({ input, environment }) })
  const text = await response.text()
  return { status: response.status, answer: response.ok ? JSON.parse(text) : text }
}

export function rulebook(args: readonly string[], stdin: string, cwd = project, entry = MAIN): unknown {
  const run = Bun.spawnSync([process.execPath, entry, ...args], { cwd, stdin: new Blob([stdin]), env: environment })
  expect(run.stderr.toString()).toBe('')
  return JSON.parse(run.stdout.toString())
}

export function written(file: string, content: string, cwd = project) {
  return { tool_name: 'Write', tool_input: { file_path: file, content }, cwd }
}

export function descendants(pid: number): readonly string[] {
  const processes = Bun.spawnSync(['ps', '-axww', '-o', 'pid=,ppid=,command=']).stdout.toString().split('\n').flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)
    return match === null ? [] : [{ pid: Number(match[1]), parent: Number(match[2]), command: match[3] ?? '' }]
  })
  const children = (parent: number): readonly string[] => processes.filter((child) => child.parent === parent).flatMap((child) => [child.command, ...children(child.pid)])
  return children(pid)
}
