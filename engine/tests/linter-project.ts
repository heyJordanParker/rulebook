import { afterEach, beforeEach, expect } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const MAIN = join(import.meta.dir, '..', 'src', 'main.ts')
const ASK = join(import.meta.dir, 'ask.ts')
export const OWN_OXLINT = join(import.meta.dir, '..', 'node_modules', 'oxlint', 'bin', 'oxlint')
export const OWN_TSC = join(import.meta.dir, '..', 'node_modules', 'typescript', 'lib', 'tsc.js')
export const NO_LINTERS_PATH = '/usr/bin:/bin'

export let home: string
export let project: string

export function useLinterProject(): void {
  beforeEach(() => {
    home = realpathSync(mkdtempSync('/tmp/rulebook-home-'))
    project = join(home, 'project')
    mkdirSync(project)
    Bun.spawnSync(['git', 'init', '-q'], { cwd: project })
  })

  afterEach(() => {
    stopBiome(home)
    rmSync(home, { recursive: true, force: true })
  })
}

export function stopBiome(home: string): void {
  Bun.spawnSync(['pkill', '-f', `biome __run_server .*${home}/`])
}

// Resolves once the program has ended. A program that never ends fails its test at the test's own time limit.
export async function stopped(pid: number): Promise<void> {
  while (Bun.spawnSync(['kill', '-0', String(pid)]).exitCode === 0) await Bun.spawn(['ps', '-p', String(pid)], { stdout: 'ignore' }).exited
}

export function write(file: string, text: string): string {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  return file
}

export function withLinters(...names: readonly string[]): void {
  write(join(project, 'rulebook.config.ts'), `export default { linters: ${JSON.stringify(names)} }\n`)
}

export function rulebook(args: readonly string[], stdin?: string, path = process.env.PATH ?? '', entry = MAIN) {
  const run = Bun.spawnSync([process.execPath, entry, ...args], {
    cwd: project,
    stdin: stdin === undefined ? 'ignore' : new Blob([stdin]),
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, 'config'), RULEBOOK_STATE_DIR: join(home, 'state'), PATH: path },
  })
  return { code: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() }
}

export function edit(tool: string, input: Record<string, unknown>, path?: string) {
  const run = rulebook(['call'], JSON.stringify({ tool_name: tool, tool_input: input, cwd: project }), path, ASK)
  expect(run.stderr).toBe('')
  return JSON.parse(run.stdout) as { refuse?: string; note?: string; failures: string[]; findings: { rule: string; line: number; level: string; isExisting: boolean }[] }
}

export function existingLineLands(file: string, old: string, edited: string, rule: string) {
  const answer = edit('Edit', { file_path: file, old_string: old, new_string: edited })
  expect(answer.refuse).toBeUndefined()
  expect(answer.findings).toContainEqual(expect.objectContaining({ rule, level: 'warning', isExisting: true }))
  expect(answer.note).toContain('there before this edit.')
}
