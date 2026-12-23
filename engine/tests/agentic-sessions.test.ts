import { expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { watch } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { agenticRule, check, edit, home, MAIN, project, useProject, write } from './project.ts'

setDefaultTimeout(60_000)
useProject()

test('two agentic rules with timeouts of 300 and 600 ms end within one 600 ms deadline, and the edit lands', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { timeout: 300, rules: { 'global/require-true-facts': { timeout: 600 } } }\n`)
  agenticRule('block-domain-words-for-code', 'model: haiku\nfailurePolicy: ignore')
  agenticRule('require-true-facts', 'timeout: 450\nfailurePolicy: ignore')
  const { claude, log } = loggingClaude(10)
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Each Slice is a commit.\n' }, claude)
  expect(existsSync(log) ? readFileSync(log, 'utf8') : '').not.toContain('end')
  expect(answer.refuse).toBeUndefined()
  expect(answer.failures).toEqual([
    'global/block-domain-words-for-code did not run on CLAUDE.md: it ran past 600 ms',
    'global/require-true-facts did not run on CLAUDE.md: it ran past 600 ms',
  ])
})

const SLOTS = Math.max(1, availableParallelism() >> 1)

function loggingClaude(seconds: number, together = 1): { readonly claude: string; readonly log: string } {
  const log = join(home, 'claude-log')
  const claude = write(join(home, 'bin', 'claude'), `#!/bin/sh
echo start >> '${log}'
until [ "$(grep -c start '${log}')" -ge ${together} ]; do sleep 0.1; done
sleep ${seconds}
echo end >> '${log}'
echo '{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"Checked."}]}}'
`)
  chmodSync(claude, 0o755)
  return { claude, log }
}

function agenticProject(name: string): string {
  const folder = join(home, name)
  mkdirSync(folder)
  Bun.spawnSync(['git', 'init', '-q'], { cwd: folder })
  for (let number = 1; number <= SLOTS; number += 1) write(join(folder, `part-${number}`, 'CLAUDE.md'), 'A fact.\n')
  return folder
}

function startCheck(cwd: string, claude: string) {
  return Bun.spawn([process.execPath, MAIN, 'check'], {
    cwd,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, 'config'), RULEBOOK_STATE_DIR: join(home, 'state'), PATH: `${dirname(claude)}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: undefined },
  })
}

test('two projects checked at once run no more agentic sessions together than half the cores, and every file gets its answer', async () => {
  agenticRule('require-true-facts', 'runs: manual')
  const { claude, log } = loggingClaude(0.4, SLOTS)
  const runs = [agenticProject('one'), agenticProject('two')].map((folder) => startCheck(folder, claude))
  const outputs = await Promise.all(runs.map((run) => new Response(run.stdout).text()))
  for (const output of outputs) expect(output).toEndWith(`${SLOTS} errors, 0 warnings in ${SLOTS} files\n`)
  let running = 0
  let most = 0
  for (const line of readFileSync(log, 'utf8').trim().split('\n')) {
    running += line === 'start' ? 1 : -1
    most = Math.max(most, running)
  }
  expect(most).toBe(SLOTS)
})

test('a check killed while its sessions run frees their slots, and another check still answers for every file', async () => {
  agenticRule('require-true-facts', 'runs: manual')
  const { claude, log } = loggingClaude(0.4)
  const changes = watch(home)
  const killed = startCheck(agenticProject('one'), claude)
  for await (const { filename } of changes) if (filename === basename(log)) break
  const other = startCheck(agenticProject('two'), claude)
  killed.kill('SIGKILL')
  expect(await new Response(other.stdout).text()).toEndWith(`${SLOTS} errors, 0 warnings in ${SLOTS} files\n`)
})

test("a rule's timeout starts once its session has a slot, so waiting for one never fails a check", async () => {
  agenticRule('require-true-facts', 'runs: manual\ntimeout: 20000')
  const files = 3 * SLOTS
  for (let number = 1; number <= files; number += 1) write(join(project, `part-${number}`, 'CLAUDE.md'), 'A fact.\n')
  const started = performance.now()
  const run = await check([], loggingClaude(6.8).claude)
  expect(performance.now() - started).toBeGreaterThan(20_000)
  expect(run.stdout).toEndWith(`${files} errors, 0 warnings in ${files} files\n`)
  expect(run.stdout).not.toContain('did not run')
})
