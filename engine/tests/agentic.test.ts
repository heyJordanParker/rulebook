import { expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { watch } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { agenticRule, answered, calls, check, edit, ENGINEER, fakeClaude, home, lineRule, MAIN, NOTHING, ORCHESTRATOR, project, rulebook, useProject, write } from './project.ts'

setDefaultTimeout(60_000)
useProject()

test('an agentic rule runs as a forked Skill with its own frontmatter, and its findings refuse the edit', async () => {
  agenticRule('block-domain-words-for-code', 'agent: explorer\nmodel: haiku\neffort: low\nallowed-tools: Read\nfiles:\n  - "**/CLAUDE.md"\nseverity: error')
  const claude = fakeClaude('{"type":"result","is_error":false,"result":"{\\"findings\\": [{\\"line\\": 1, \\"message\\": \\"Slice names a commit here.\\"}]}"}')
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Each Slice is a commit.\n' }, claude)
  expect(answer.refuse).toContain('1  error  global/block-domain-words-for-code  Slice names a commit here.')
  const recorded = readFileSync(calls, 'utf8')
  for (const part of ['-p', '--output-format stream-json', '--plugin-dir', '{"disableAllHooks":true,"enabledPlugins":{}}', '"context":"fork"', '"agent":"explorer"', '"model":"haiku"', '"effort":"low"', '"allowed-tools":["Read"]', '"disallowed-tools":["Edit","Write","MultiEdit","NotebookEdit"]', '1 | Each Slice is a commit.']) expect(recorded).toContain(part)
})

test("an agentic rule's findings count when its subagent answers through the StructuredOutput tool", async () => {
  agenticRule('require-true-facts', 'model: sonnet')
  const stream = [
    '{"type":"assistant","parent_tool_use_id":"forked-command-rulebook-rule:check","message":{"content":[{"type":"tool_use","name":"StructuredOutput","input":{"findings":[{"line":1,"message":"The code says otherwise."}]}}]}}',
    '{"type":"result","subtype":"success","is_error":false,"result":"Command completed"}',
  ].join('\n')
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, fakeClaude(stream))).refuse).toContain('1  error  global/require-true-facts  The code says otherwise.')
})

test('an agentic session gets its Skill as the prompt argument, so it starts even when Claude Code stops waiting for stdin', async () => {
  agenticRule('require-true-facts', 'model: haiku')
  const claude = write(join(home, 'bin', 'claude'), `#!/bin/sh
if [ "$1" != "/rulebook-rule:check" ]; then echo 'Error: Input must be provided either through stdin or as a prompt argument when using --print' >&2; exit 1; fi
echo '{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"The code says otherwise."}]}}'
`)
  chmodSync(claude, 0o755)
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, claude)
  expect(answer.failures).toEqual([])
  expect(answer.refuse).toContain('1  error  global/require-true-facts  The code says otherwise.')
})

test('a manual rule never runs on an edit, and runs when rulebook runs', async () => {
  agenticRule('require-true-facts', 'runs: manual')
  const claude = fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"The code says otherwise."}]}}')
  expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, claude)).toEqual(NOTHING)
  write(join(project, 'CLAUDE.md'), 'A fact.\n')
  const run = await check([], claude)
  expect(run.code).toBe(1)
  expect(run.stdout).toBe('CLAUDE.md\n  1  error  global/require-true-facts  The code says otherwise.\n     > A fact.\n\n1 error, 0 warnings in 1 file\n')
})

test('a Jev rule that names an agent fails to load, and a config that sets model jev and an agent on one rule fails', async () => {
  agenticRule('require-true-facts', 'model: jev\nagent: explorer')
  const { failures } = JSON.parse(rulebook(['inspect', 'rules']).stdout) as { failures: string[] }
  expect(failures).toEqual([`${join(home, 'config', 'rulebook', 'rules', 'require-true-facts.md')}: model jev runs the rule on Jev, which runs no agent, so rulebook does not read agent. The rule global/require-true-facts checks nothing until it loads.`])
  agenticRule('require-true-facts', 'agent: explorer')
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/require-true-facts': { model: 'jev', effort: 'low' } } }\n`)
  const run = await check(['--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe('rulebook: A rulebook config sets effort on global/require-true-facts, which runs on Jev, and Jev runs no agent.\n')
})

test('a threshold on a Claude rule or outside 0 to 1 fails to load, and a config that sets one on a Claude rule fails', async () => {
  const source = join(home, 'config', 'rulebook', 'rules', 'require-true-facts.md')
  const failures = async () => (JSON.parse(rulebook(['inspect', 'rules']).stdout) as { failures: string[] }).failures
  agenticRule('require-true-facts', 'model: sonnet\nthreshold: 0.9')
  expect(await failures()).toEqual([`${source}: threshold is the probability Jev must give a line to pass, so it needs model: jev. The rule global/require-true-facts checks nothing until it loads.`])
  agenticRule('require-true-facts', 'model: jev\nthreshold: 90')
  expect(await failures()).toEqual([`${source}: threshold is a probability above 0 and at most 1. The rule global/require-true-facts checks nothing until it loads.`])
  agenticRule('require-true-facts', 'model: sonnet')
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/require-true-facts': { threshold: 0.9 } } }\n`)
  const run = await check(['--skip=agentic'])
  expect(run.code).toBe(2)
  expect(run.stderr).toBe("rulebook: A rulebook config sets threshold on global/require-true-facts, which runs on Claude Code. threshold is the probability Jev must give a line to pass, so it needs model: 'jev'.\n")
})

test('two agentic rules with timeouts of 300 and 600 ms end within one 600 ms deadline, and the edit lands', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { timeout: 300, rules: { 'global/require-true-facts': { timeout: 600 } } }\n`)
  agenticRule('block-domain-words-for-code', 'model: haiku\nfailurePolicy: ignore')
  agenticRule('require-true-facts', 'timeout: 450\nfailurePolicy: ignore')
  const started = performance.now()
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Each Slice is a commit.\n' }, fakeClaude('{}', 5))
  expect(performance.now() - started).toBeLessThan(3_000)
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
  agenticRule('require-true-facts', 'runs: manual\ntimeout: 5000')
  const files = 3 * SLOTS
  for (let number = 1; number <= files; number += 1) write(join(project, `part-${number}`, 'CLAUDE.md'), 'A fact.\n')
  const started = performance.now()
  const run = await check([], loggingClaude(2).claude)
  expect(performance.now() - started).toBeGreaterThan(5_000)
  expect(run.stdout).toEndWith(`${files} errors, 0 warnings in ${files} files\n`)
  expect(run.stdout).not.toContain('did not run')
})

test('an agentic session starts with every enabled plugin and MCP server off, except those its rule names', async () => {
  write(join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'inbox@market': true, 'reviewer@market': true } }))
  write(join(project, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'docs@market': true } }))
  write(join(project, '.claude', 'settings.local.json'), JSON.stringify({ enabledPlugins: { 'local@market': true } }))
  const started = async (frontmatter: string): Promise<string> => {
    rmSync(calls, { force: true })
    agenticRule('require-true-facts', frontmatter)
    await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[]}}'))
    return readFileSync(calls, 'utf8').split('\n')[0] ?? ''
  }
  const bare = await started('model: haiku')
  expect(bare).toContain('"enabledPlugins":{"inbox@market":false,"reviewer@market":false,"docs@market":false,"local@market":false}')
  expect(bare).toContain('--strict-mcp-config')
  expect(await started('agent: reviewer:facts')).toContain('"enabledPlugins":{"inbox@market":false,"docs@market":false,"local@market":false}')
  const mcp = await started('allowed-tools: mcp__plugin_docs_search__find')
  expect(mcp).toContain('"enabledPlugins":{"inbox@market":false,"reviewer@market":false,"local@market":false}')
  expect(mcp).not.toContain('--strict-mcp-config')
})

test('an agentic session whose rule names Grep or Glob and no Bash gets those tools and no shell', async () => {
  const started = async (allowed: string): Promise<string> => {
    rmSync(calls, { force: true })
    agenticRule('require-true-facts', `allowed-tools: ${allowed}`)
    await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' }, fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[]}}'))
    return readFileSync(calls, 'utf8').split('\n')[0] ?? ''
  }
  const search = await started('Read, Grep, Glob')
  expect(search).toContain('--allowedTools Grep Glob')
  expect(search).toContain('NotebookEdit Bash')
  for (const allowed of ['Read', 'Read, Grep, Bash(git log *)']) {
    const other = await started(allowed)
    expect(other).not.toContain('--allowedTools')
    expect(other).not.toContain('NotebookEdit Bash')
  }
})

test('rulebook check --skip skips a rule, every rule of a plugin, and every agentic rule', async () => {
  const dash = String.fromCharCode(0x2014)
  agenticRule('block-domain-words', 'model: haiku')
  write(join(project, 'CLAUDE.md'), `It probably works ${dash} now.\n`)
  const claude = fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"Slice names a commit here."}]}}')
  const rules = async (args: readonly string[]) => (JSON.parse((await check(['--reporter=json', ...args], claude)).stdout) as { reports: { findings: { rule: string }[] }[] }).reports.flatMap(({ findings }) => findings.map(({ rule }) => rule))
  expect(await rules([])).toEqual(['global/block-domain-words', 'global/block-em-dashes', 'global/block-hedging'])
  expect(await rules(['--skip=agentic'])).toEqual(['global/block-em-dashes', 'global/block-hedging'])
  expect(await rules(['--skip=global/block-hedging', '--skip=agentic'])).toEqual(['global/block-em-dashes'])
  expect(await rules(['--skip=global'])).toEqual([])
})

test('an agentic rule with roles starts Claude Code only for a session that holds one of them, and a reply rule with roles refuses only their replies', async () => {
  agenticRule('require-true-facts', 'roles: engineer, analyst')
  write(join(home, 'config', 'rulebook', 'rules', 'block-hedged-replies.ts'), lineRule("Don't hedge a reply.", 'maybe', "files: ['@reply'], roles: ['engineer'], "))
  const claude = fakeClaude('{"type":"result","is_error":false,"structured_output":{"findings":[{"line":1,"message":"The code says otherwise."}]}}')
  const refusal = async (question: string, input: Record<string, unknown>) => (await answered(question, input, claude)).refuse
  const fact = { tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: 'A fact.\n' } }
  expect(await refusal('call', { ...fact, roles: ORCHESTRATOR })).toBeUndefined()
  expect(existsSync(calls)).toBe(false)
  expect(await refusal('call', { ...fact, roles: ENGINEER })).toContain('global/require-true-facts')
  expect(await refusal('stop', { reply: 'It works, maybe.', roles: ENGINEER })).toContain('global/block-hedged-replies')
  expect(await refusal('stop', { reply: 'It works, maybe.', roles: ORCHESTRATOR })).toBeUndefined()
})
