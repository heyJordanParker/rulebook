import { dlopen, ptr } from 'bun:ffi'
import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const MAIN = join(import.meta.dir, '..', 'src', 'main.ts')
const ASK = join(import.meta.dir, 'ask.ts')
const EM_DASH = String.fromCharCode(0x2014)

const EM_DASH_RULE = `import { defineRule } from '@cmodjs/rulebook'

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

const NPM_RUN_RULE = "export default { description: 'Run just, never npm run.', create: (context) => { context.sourceCode.lines.forEach((text, index) => { if (text.includes('npm run')) context.report({ loc: { start: { line: index + 1, column: 0 } } }) }); return {} } }\n"

setDefaultTimeout(120_000)

let home: string
let project: string
let environment: Record<string, string>
let server: { readonly pid: number; readonly socket: string; stop(): Promise<void> }
let jev: Bun.Server<undefined> | undefined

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
  await jev?.stop()
  jev = undefined
  rmSync(home, { recursive: true, force: true })
})

function write(file: string, text: string): string {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  return file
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

async function ask(question: string, input: unknown): Promise<{ readonly status: number; readonly answer: unknown }> {
  const response = await fetch(`http://localhost/${question}`, { unix: server.socket, method: 'POST', body: JSON.stringify({ input, environment }) })
  const text = await response.text()
  return { status: response.status, answer: response.ok ? JSON.parse(text) : text }
}

function rulebook(args: readonly string[], stdin: string, cwd = project, entry = MAIN): unknown {
  const run = Bun.spawnSync([process.execPath, entry, ...args], { cwd, stdin: new Blob([stdin]), env: environment })
  expect(run.stderr.toString()).toBe('')
  return JSON.parse(run.stdout.toString())
}

function written(file: string, content: string, cwd = project) {
  return { tool_name: 'Write', tool_input: { file_path: file, content }, cwd }
}

function descendants(pid: number): readonly string[] {
  const processes = Bun.spawnSync(['ps', '-axww', '-o', 'pid=,ppid=,command=']).stdout.toString().split('\n').flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)
    return match === null ? [] : [{ pid: Number(match[1]), parent: Number(match[2]), command: match[3] ?? '' }]
  })
  const children = (parent: number): readonly string[] => processes.filter((child) => child.parent === parent).flatMap((child) => [child.command, ...children(child.pid)])
  return children(pid)
}

function footprintKilobytes(pid: number): number {
  const { symbols } = dlopen('/usr/lib/libproc.dylib', { proc_pid_rusage: { args: ['i32', 'i32', 'ptr'], returns: 'i32' } })
  const usage = new BigUint64Array(12)
  expect(symbols.proc_pid_rusage(pid, 0, ptr(usage))).toBe(0)
  return Number(usage[9]) / 1024
}

test("the rulebook server answers call, stop, and rules with the same JSON a fresh process answers, and rules as rulebook inspect rules prints it", async () => {
  write(join(project, 'rulebook.config.ts'), "export default { messages: { inbox: { tools: ['mcp__inbox__*'] } } }\n")
  const file = write(join(project, 'CLAUDE.md'), `Old line ${EM_DASH} here.\nSecond line.\n`)
  const edits = [
    written(join(project, 'CLAUDE.md'), `# Facts\n\nRun it ${EM_DASH} it restows.\n`),
    written(join(project, 'CLAUDE.md'), 'It probably works.\n'),
    written(join(project, 'notes.md'), `Run it ${EM_DASH} now.\n`),
    { tool_name: 'Edit', tool_input: { file_path: file, old_string: 'Second line.', new_string: 'Second line, now edited.' }, cwd: project },
  ]
  for (const edit of edits) expect(await ask('call', edit)).toEqual({ status: 200, answer: rulebook(['call'], JSON.stringify(edit), project, ASK) })
  for (const reply of [`It probably works.\nRun it ${EM_DASH} now.`, 'Shipped.']) {
    expect(await ask('stop', { cwd: project, reply })).toEqual({ status: 200, answer: rulebook(['stop'], JSON.stringify({ cwd: project, reply }), project, ASK) })
  }
  expect(await ask('rules', { cwd: project })).toEqual({ status: 200, answer: rulebook(['inspect', 'rules'], '') })
})

test('a session whose folder was removed keeps the rules of the nearest folder above it, and a write those of its own file', async () => {
  const removed = join(project, 'worktrees', '1', 'src')
  const line = `Run it ${EM_DASH} now.`
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': { files: ['**', '@reply', '@inbox'] } } }\n")
  const questions = [
    ['call', written(join(project, 'notes.md'), `${line}\n`, removed)],
    ['stop', { cwd: removed, reply: line }],
    ['text', { cwd: removed, name: '@inbox', text: line }],
  ] as const
  for (const [question, input] of questions) {
    const { status, answer } = await ask(question, input)
    expect({ question, status, refuse: (answer as { refuse?: string }).refuse }).toEqual({ question, status: 200, refuse: expect.stringContaining('global/block-em-dashes') })
  }
  expect(await ask('rules', { cwd: removed })).toEqual(await ask('rules', { cwd: project }))
  expect(await ask('record', { tool_name: 'Bash', tool_input: { command: 'git worktree remove .' }, cwd: removed, session_id: 'gone', success: true, output: '' })).toEqual({ status: 200, answer: {} })
})

test("the rulebook server answers text with each rule that covers the message's @-name, and a rule severity the question sends wins", async () => {
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': { files: ['@inbox/**'] } } }\n")
  const item = { cwd: project, name: '@inbox/6649fe37-12.md', text: `Ship it ${EM_DASH} today.` }
  expect(await ask('text', item)).toEqual({ status: 200, answer: rulebook(['text'], JSON.stringify(item), project, ASK) })
  expect(await ask('text', item)).toMatchObject({ status: 200, answer: { refuse: `Inbox refused. Fix every error, then send it again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Ship it ${EM_DASH} today.` } })
  await ask('text', { ...item, session_id: 'session-1' })
  expect(await ask('text', { ...item, session_id: 'session-1' })).toMatchObject({ status: 200, answer: { refuse: expect.stringMatching(/^Refused again \(attempt 2\)/) } })
  expect(await ask('text', { ...item, name: '@board/general/6649fe37-12.md' })).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect(await ask('text', { ...item, rules: { 'global/block-em-dashes': 'off' } })).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect(await ask('text', { ...item, name: 'inbox.md' })).toMatchObject({ status: 500 })
})

test('the rulebook server answers check with what rulebook check prints for the files named or the text on stdin, in a fresh process, and its exit code', async () => {
  write(join(project, 'CLAUDE.md'), `Run it ${EM_DASH} now.\nIt probably works.\n`)
  write(join(project, 'docs', 'CLAUDE.md'), 'A fact.\n')
  const fresh = (args: readonly string[], stdin = '') => {
    const run = Bun.spawnSync([process.execPath, MAIN, 'check', ...args], { cwd: project, stdin: new Blob([stdin]), env: environment })
    expect(run.stderr.toString()).toBe('')
    return { status: 200, answer: { output: run.stdout.toString().replace(/\n$/, ''), exitCode: run.exitCode } }
  }
  for (const [files, reporter] of [[['CLAUDE.md', 'docs/CLAUDE.md'], 'json'], [['CLAUDE.md'], 'default'], [['docs/CLAUDE.md'], 'default']] as const) {
    expect(await ask('check', { cwd: project, files, reporter })).toEqual(fresh([`--reporter=${reporter}`, ...files]))
  }
  for (const [path, text, reporter] of [['CLAUDE.md', `Run it ${EM_DASH} now.\n`, 'default'], ['docs/CLAUDE.md', 'It probably works.\n', 'json'], ['@reply', `Run it ${EM_DASH} now.`, 'json'], ['@reply', 'Shipped.', 'default']] as const) {
    expect(await ask('check', { cwd: project, stdin: { path, text }, reporter })).toEqual(fresh([`--reporter=${reporter}`, `--stdin-file-path=${path}`], text))
  }
  expect(await ask('check', { cwd: project, stdin: { path: '@reply', text: 'Shipped.' } })).toEqual({ status: 200, answer: { output: '', exitCode: 0 } })
  expect(await ask('check', { cwd: project, files: ['CLAUDE.md'], stdin: { path: '@reply', text: 'Shipped.' } })).toMatchObject({ status: 500 })
  expect(await ask('check', { cwd: join(project, 'docs'), files: ['CLAUDE.md', '../CLAUDE.md'] })).toMatchObject({ status: 200, answer: { exitCode: 1, output: expect.stringContaining('1 error, 1 warning in 2 files') } })
  expect(await ask('check', { cwd: project, files: ['missing.md'] })).toEqual({ status: 500, answer: 'missing.md does not exist.' })
})

test('a rule file edited on disk takes effect on the next request, and a new rulebook config on the walk does too', async () => {
  const rule = join(home, 'config', 'rulebook', 'rules', 'block-em-dashes.ts')
  const claudeMd = join(project, 'docs', 'CLAUDE.md')
  expect(await ask('call', written(claudeMd, `Run it ${EM_DASH} now.\n`))).toMatchObject({ answer: { findings: [{ rule: 'global/block-em-dashes', message: 'Split the sentence at the em dash.' }] } })
  write(rule, EM_DASH_RULE.replace('Split the sentence at the em dash.', 'Write two sentences.'))
  expect(await ask('call', written(claudeMd, `Run it ${EM_DASH} now.\n`))).toMatchObject({ answer: { findings: [{ rule: 'global/block-em-dashes', message: 'Write two sentences.' }] } })
  write(join(project, 'docs', 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'off' } }\n")
  expect(await ask('call', written(claudeMd, `Run it ${EM_DASH} now.\n`))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
})

test('a rule that fails to load is listed by one rules answer across every session and project, until a load finds it fixed, and is listed again when it breaks again', async () => {
  const other = join(home, 'other')
  mkdirSync(other)
  Bun.spawnSync(['git', 'init', '-q'], { cwd: other })
  const rule = join(home, 'config', 'rulebook', 'rules', 'block-x.ts')
  const broken = `${rule}: a rule needs a description: the Rule in one line of plain words, such as "Don't write em dashes." The rule global/block-x checks nothing until it loads.`
  const failuresOf = async (cwd: string) => ((await ask('rules', { cwd })).answer as { failures: readonly string[] }).failures
  write(rule, 'export default { create: () => ({}) }\n')
  expect(await failuresOf(project)).toEqual([broken])
  expect(await failuresOf(project)).toEqual([])
  expect(await failuresOf(other)).toEqual([])
  write(join(project, 'CLAUDE.md'), 'A fact.\n')
  expect(await failuresOf(project)).toEqual([])
  write(rule, "export default { description: 'Write x.', create: () => ({}) }\n")
  expect(await failuresOf(project)).toEqual([])
  write(rule, 'export default { create: () => ({}) }\n')
  expect(await failuresOf(other)).toEqual([broken])
  expect(await failuresOf(project)).toEqual([])
  expect((rulebook(['inspect', 'rules'], '') as { failures: readonly string[] }).failures).toEqual([broken])
})

test.if(process.platform === 'darwin')("the rulebook server frees each worker it replaces: 400 rule file edits, each followed by a request and a worker replacement, add under 100 MB to its physical footprint", async () => {
  const rule = join(home, 'config', 'rulebook', 'rules', 'block-em-dashes.ts')
  const footprints: number[] = []
  for (let edit = 1; edit <= 500; edit += 1) {
    write(rule, EM_DASH_RULE.replace('Split the sentence at the em dash.', `Split the sentence at the em dash, edit ${edit}.`))
    expect(await ask('call', written(join(project, 'CLAUDE.md'), `Run it ${EM_DASH} now.\n`))).toMatchObject({ answer: { findings: [{ message: `Split the sentence at the em dash, edit ${edit}.` }] } })
    if (edit === 100 || edit === 500) footprints.push(footprintKilobytes(server.pid))
  }
  const [settled = 0, later = 0] = footprints
  console.log(`physical footprint of the rulebook server: ${Math.round(settled)} KB after edit 100, ${Math.round(later)} KB after edit 500`)
  expect(later - settled).toBeLessThan(100 * 1024)
})

test.if(process.platform === 'darwin')('the rulebook server frees the syntax trees of the files it checks: 150 writes of a 100 KB TypeScript file keep its physical footprint under 300 MB', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-any.ts'), "export default { description: 'Type it.', files: ['**/*.ts'], create: (context) => ({ predefined_type: (node) => { if (node.text() === 'any') context.report({ node }) } }) }\n")
  const code = 'export function sum(values: readonly number[]): number {\n  return values.reduce((total, value) => total + value, 0)\n}\n'.repeat(1_000)
  const footprints: number[] = []
  for (let edit = 1; edit <= 150; edit += 1) {
    expect(await ask('call', written(join(project, 'src', 'sum.ts'), `${code}// ${edit}\n`))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
    footprints.push(footprintKilobytes(server.pid))
  }
  const highest = Math.max(...footprints)
  console.log(`highest physical footprint of the rulebook server over 150 writes: ${Math.round(highest / 1024)} MB`)
  expect(highest).toBeLessThan(300 * 1024)
})

test('two projects with different configs, checked through one server, each get only their own rules', async () => {
  const other = join(home, 'other')
  mkdirSync(other)
  Bun.spawnSync(['git', 'init', '-q'], { cwd: other })
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, rules: { 'global/block-hedging': 'off' } }\n")
  write(join(project, 'rules', 'block-npm-run.ts'), NPM_RUN_RULE)
  write(join(other, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'off' } }\n")
  const text = `It probably works.\nRun npm run ${EM_DASH} now.\n`
  const rulesOf = async (cwd: string) => ((await ask('call', written(join(cwd, 'CLAUDE.md'), text, cwd))).answer as { findings: { rule: string }[] }).findings.map(({ rule }) => rule)
  expect(await rulesOf(project)).toEqual(['app/block-npm-run', 'global/block-em-dashes'])
  expect(await rulesOf(other)).toEqual(['global/block-hedging'])
  expect(await rulesOf(project)).toEqual(['app/block-npm-run', 'global/block-em-dashes'])
})

test('an edited stylelint.config.mjs takes effect on the next request, though the server keeps Stylelint loaded', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['stylelint'] }\n")
  const config = write(join(project, 'stylelint.config.mjs'), "export default { rules: { 'color-no-invalid-hex': true } }\n")
  const css = written(join(project, 'src', 'app.css'), 'a {\n  color: #ggg;\n}\nb {}\n')
  const rulesOf = async () => ((await ask('call', css)).answer as { findings: { rule: string }[] }).findings.map(({ rule }) => rule)
  expect(await rulesOf()).toEqual(['stylelint/color-no-invalid-hex'])
  write(config, "export default { rules: { 'block-no-empty': true } }\n")
  expect(await rulesOf()).toEqual(['stylelint/block-no-empty'])
})

test('one tsc, Biome, and oxlint language server per project answers every write, and an edited biome.json takes effect on the next write', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['tsc', 'biome', 'oxlint'] }\n")
  write(join(project, 'tsconfig.json'), '{ "compilerOptions": { "strict": true } }\n')
  mkdirSync(join(project, 'node_modules'))
  symlinkSync(join(import.meta.dir, '..', 'node_modules', 'typescript'), join(project, 'node_modules', 'typescript'))
  const biome = write(join(project, 'biome.json'), '{ "formatter": { "indentStyle": "space" }, "linter": { "rules": { "suspicious": { "noDebugger": "error" } } } }\n')
  const app = (content: string) => written(join(project, 'src', 'app.ts'), content)
  const rulesOf = async (call: unknown) => ((await ask('call', call)).answer as { findings: { rule: string; line: number }[] }).findings.map(({ rule, line }) => `${line} ${rule}`)
  expect(await rulesOf(app('export const total: number = 2;\n'))).toEqual([])
  expect(await rulesOf(app('export const total: number = "two";\n'))).toEqual(['1 tsc/TS2322'])
  expect(await rulesOf(app('export function total(): number {\n  debugger;\n  return  2;\n}\n'))).toEqual(['2 biome/suspicious/noDebugger', '2 oxlint/no-debugger', '3 biome/format'])
  expect(await rulesOf(app('export const total: number = 2;\n'))).toEqual([])
  expect(descendants(server.pid).filter((command) => command.endsWith('--lsp --stdio'))).toHaveLength(1)
  write(biome, '{ "formatter": { "indentStyle": "tab" } }\n')
  expect(await rulesOf(app('export const total: number = 2;\n'))).toEqual([])
  expect(await rulesOf(app('export function total(): number {\n  return 2;\n}\n'))).toEqual(['2 biome/format'])
})

test('a broken config fails the answer with its reason, and the fixed config answers on the next request', async () => {
  const config = write(join(project, 'rulebook.config.ts'), "export default { lint: true }\n")
  expect(await ask('call', written(join(project, 'CLAUDE.md'), 'A fact.\n'))).toEqual({ status: 500, answer: `${config}: "lint" is not a rulebook config key. The keys are extends, plugins, files, tests, timeout, existingErrors, rules, linters, programs, messages.` })
  write(config, 'export default {}\n')
  expect(await ask('call', written(join(project, 'CLAUDE.md'), 'A fact.\n'))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
})

test("an agentic rule of a session on a profile runs claude with the profile's CLAUDE_CONFIG_DIR, and one of a session without a profile runs it without one", async () => {
  const profile = join(home, '.claude', 'profiles', 'copywriter')
  const seen = join(home, 'claude-config-dirs')
  const claude = write(join(home, 'bin', 'claude'), `#!/bin/sh\nprintf '%s\\n' "\${CLAUDE_CONFIG_DIR:-none}" >> '${seen}'\ncat > /dev/null\necho '{"type":"result","is_error":false,"structured_output":{"findings":[]}}'\n`)
  Bun.spawnSync(['chmod', '755', claude])
  write(join(home, 'config', 'rulebook', 'rules', 'require-true-facts.md'), "---\ndescription: Don't state a Fact the code contradicts.\n---\n\nReport each Fact the code contradicts.\n")
  environment.PATH = `${dirname(claude)}:${environment.PATH}`
  const edit = written(join(project, 'CLAUDE.md'), 'A fact.\n')
  const onProfile = await fetch('http://localhost/call', { unix: server.socket, method: 'POST', body: JSON.stringify({ input: edit, environment: { ...environment, CLAUDE_CONFIG_DIR: profile } }) })
  expect(await onProfile.json()).toEqual({ failures: [], findings: [] })
  expect(await ask('call', edit)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect((await Bun.file(seen).text()).trim().split('\n')).toEqual([profile, 'none'])
})

type JevRequest = { readonly authorization: string | null; readonly body: { readonly model: string; readonly state: { readonly rule: string; readonly lines: string }; readonly questions: Record<string, { readonly type: string; readonly instructions: string }> } }

function fakeJev(): readonly JevRequest[] {
  const requests: JevRequest[] = []
  jev = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const body = (await request.json()) as JevRequest['body']
      requests.push({ authorization: request.headers.get('authorization'), body })
      const lines = new Map(body.state.lines.split('\n').map((numbered) => [`line_${numbered.slice(0, numbered.indexOf(' |')).trim()}`, numbered]))
      const follows = (line: string) => (line.includes('Slice') ? 0.1 : line.includes('maybe') ? 0.8 : 0.95)
      const answers = Object.fromEntries(Object.keys(body.questions).map((name) => [name, { type: 'noul', noul: follows(lines.get(name) ?? '') }]))
      return Response.json({ model: 'jev-1.14.0', answers, usage: { input_tokens: 1, output_tokens: 1 } })
    },
  })
  environment.JEV_BASE_URL = `http://127.0.0.1:${jev.port}`
  fakeCmod()
  write(join(home, 'jev-key'), 'stored-key')
  return requests
}

function fakeCmod(): void {
  const key = join(home, 'jev-key')
  const cmod = write(join(home, '.local', 'share', 'cmod', 'programs', 'cmod'), `#!/bin/sh\nif [ "$*" = 'secret get rulebook jev' ] && [ -f '${key}' ]; then cat '${key}'; fi\n`)
  Bun.spawnSync(['chmod', '755', cmod])
}

function jevRule(frontmatter: string): void {
  write(join(home, 'config', 'rulebook', 'rules', 'block-domain-words.md'), `---\ndescription: Name code with code words, never Domain.md words.\n${frontmatter}\n---\n\nReport each Domain.md word that names code.\n`)
}

test('a rule with model: jev asks Jev whether each line that holds text follows the rule, and a line under the threshold refuses the edit', async () => {
  const requests = fakeJev()
  jevRule('model: jev')
  expect(await ask('call', written(join(project, 'CLAUDE.md'), 'Each Slice is a commit.\n\nRun the tests.\n'))).toEqual({ status: 200, answer: expect.objectContaining({ refuse: 'Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  global/block-domain-words  Name code with code words, never Domain.md words.\n     > Each Slice is a commit.' }) })
  expect(requests).toHaveLength(1)
  const [{ authorization, body }] = requests as [JevRequest]
  expect(authorization).toBe('Bearer stored-key')
  expect(body.model).toBe('jev-latest')
  expect(body.state.rule).toBe('Name code with code words, never Domain.md words.\n\nReport each Domain.md word that names code.')
  expect(body.state.lines).toBe('1 | Each Slice is a commit.\n2 | \n3 | Run the tests.\n4 | ')
  expect(Object.keys(body.questions)).toEqual(['line_1', 'line_3'])
  expect(body.questions.line_3).toMatchObject({ type: 'noul', instructions: 'Line 3 of the file follows the rule.' })
})

test('a line Jev gives 0.8 passes at the default threshold of 0.7, and fails a rule or a config that sets 0.9', async () => {
  fakeJev()
  const edit = written(join(project, 'CLAUDE.md'), 'Each step maybe runs.\n')
  jevRule('model: jev')
  expect(await ask('call', edit)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  jevRule('model: jev\nthreshold: 0.9')
  expect(await ask('call', edit)).toMatchObject({ status: 200, answer: { refuse: expect.stringContaining('1  error  global/block-domain-words') } })
  jevRule('model: jev')
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-domain-words': { threshold: 0.9 } } }\n")
  expect(await ask('call', edit)).toMatchObject({ status: 200, answer: { refuse: expect.stringContaining('1  error  global/block-domain-words') } })
})

test("a config that sets model: 'jev' runs a Claude rule on Jev, whatever agent the rule names", async () => {
  const requests = fakeJev()
  jevRule('model: haiku\nagent: explorer')
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-domain-words': { model: 'jev' } } }\n")
  expect(await ask('call', written(join(project, 'CLAUDE.md'), 'Each Slice is a commit.\n'))).toMatchObject({ status: 200, answer: { refuse: expect.stringContaining('1  error  global/block-domain-words') } })
  expect(requests.map(({ body }) => body.model)).toEqual(['jev-latest'])
})

test('a file too long for one Jev request asks Jev in windows of whole lines, each line once, and flags the lines of every window', async () => {
  const requests = fakeJev()
  jevRule('model: jev')
  const lines = Array.from({ length: 3_000 }, (_, index) => (index === 2_990 ? 'Each Slice is a commit.' : `Step ${index + 1} writes its log.`))
  const { answer } = await ask('call', written(join(project, 'CLAUDE.md'), `${lines.join('\n')}\n`))
  expect((answer as { findings: { line: number }[] }).findings.map(({ line }) => line)).toEqual([2_991])
  expect(requests.length).toBeGreaterThan(1)
  expect(requests.flatMap(({ body }) => Object.keys(body.questions).map((name) => Number(name.slice('line_'.length)))).toSorted((a, b) => a - b)).toEqual(lines.map((_, index) => index + 1))
  expect(requests.map(({ body }) => body.state.lines.split('\n').length).reduce((sum, count) => sum + count)).toBe(3_001)
})

test('a Jev answer that fails with a page that is not JSON lands the edit with a note that names its status and its text', async () => {
  jev = Bun.serve({ port: 0, fetch: () => new Response('<html>502 Bad Gateway</html>', { status: 502 }) })
  environment.JEV_BASE_URL = `http://127.0.0.1:${jev.port}/`
  fakeCmod()
  write(join(home, 'jev-key'), 'stored-key')
  jevRule('model: jev\nfailurePolicy: ignore')
  expect(await ask('call', written(join(project, 'CLAUDE.md'), 'Each Slice is a commit.\n'))).toEqual({ status: 200, answer: { failures: ['global/block-domain-words did not run on CLAUDE.md: Jev answered 502: <html>502 Bad Gateway</html>'], findings: [], note: expect.any(String) } })
})

test("a Jev rule reads its key from rulebook's cmod secret, and the first check after the key is stored runs without a restart", async () => {
  const requests = fakeJev()
  rmSync(join(home, 'jev-key'))
  jevRule('model: jev\nfailurePolicy: ignore')
  const edit = written(join(project, 'CLAUDE.md'), 'Each Slice is a commit.\n')
  expect(await ask('call', edit)).toMatchObject({ answer: { failures: ['global/block-domain-words did not run on CLAUDE.md: global/block-domain-words runs on Jev, and rulebook has no Jev key. Store your TypeSafe API key with `cmod secret store rulebook jev`, which reads it on stdin.'] } })
  write(join(home, 'jev-key'), 'stored-key')
  expect(await ask('call', edit)).toMatchObject({ answer: { refuse: expect.stringContaining('1  error  global/block-domain-words') } })
  expect(requests.map(({ authorization }) => authorization)).toEqual(['Bearer stored-key'])
})

test('edits to an existing file list the project files once per worker, and a CLAUDE.md that a checked write creates brings its imports in', async () => {
  const log = join(home, 'git-calls')
  const git = write(join(home, 'bin', 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec '${Bun.which('git')}' "$@"\n`)
  Bun.spawnSync(['chmod', '755', git])
  await server.stop()
  environment.PATH = `${dirname(git)}:${environment.PATH}`
  server = await served()
  const notes = write(join(project, 'docs', 'notes.md'), 'A note.\n')
  const edited = { tool_name: 'Edit', tool_input: { file_path: notes, old_string: 'A note.', new_string: `A note ${EM_DASH} edited.` }, cwd: project }
  expect(await ask('call', edited)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect(await ask('call', edited)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect((await Bun.file(log).text()).trim().split('\n').filter((call) => call.startsWith('ls-files'))).toHaveLength(1)

  expect(await ask('call', written(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n'))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  write(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n')
  expect(await ask('call', edited)).toMatchObject({ status: 200, answer: { refuse: expect.stringContaining('Edit to docs/notes.md refused.') } })
})

test("a CLAUDE.md that a checked write creates brings its imports in, even when another session's check runs before the write lands", async () => {
  const notes = write(join(project, 'docs', 'notes.md'), 'A note.\n')
  const edited = { tool_name: 'Edit', tool_input: { file_path: notes, old_string: 'A note.', new_string: `A note ${EM_DASH} edited.` }, cwd: project }
  expect(await ask('call', written(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n'))).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  expect(await ask('call', edited)).toEqual({ status: 200, answer: { failures: [], findings: [] } })
  write(join(project, 'docs', 'CLAUDE.md'), '@notes.md\n')
  expect(await ask('call', edited)).toMatchObject({ status: 200, answer: { refuse: expect.stringContaining('Edit to docs/notes.md refused.') } })
})

test('a config that fails on a missing plugin folder, a missing extends file, or an extends file that does not parse answers on the next request once that path is fixed', async () => {
  const npmRunRule = NPM_RUN_RULE
  const extending = "export default { extends: ['./shared.config.ts'] }\n"
  const cases = [
    { name: 'plugin', config: "export default { plugins: { app: './rules' } }\n", broken: undefined, fixed: ['rules/block-npm-run.ts', npmRunRule], rules: ['app/block-npm-run', 'global/block-em-dashes'] },
    { name: 'extends', config: extending, broken: undefined, fixed: ['shared.config.ts', 'export default {}\n'], rules: ['global/block-em-dashes'] },
    { name: 'parse', config: extending, broken: ['shared.config.ts', 'export default {\n'], fixed: ['shared.config.ts', 'export default {}\n'], rules: ['global/block-em-dashes'] },
  ] as const
  for (const { name, config, broken, fixed, rules } of cases) {
    const folder = join(home, name)
    mkdirSync(folder)
    Bun.spawnSync(['git', 'init', '-q'], { cwd: folder })
    write(join(folder, 'rulebook.config.ts'), config)
    if (broken !== undefined) write(join(folder, broken[0]), broken[1])
    const edit = written(join(folder, 'CLAUDE.md'), `Run npm run ${EM_DASH} now.\n`, folder)
    expect({ name, status: (await ask('call', edit)).status }).toEqual({ name, status: 500 })
    write(join(folder, fixed[0]), fixed[1])
    const { status, answer } = await ask('call', edit)
    expect({ name, status, rules: (answer as { findings?: { rule: string }[] }).findings?.map(({ rule }) => rule) }).toEqual({ name, status: 200, rules: [...rules] })
  }
})

test('a question that sends no environment fails, and never runs in the environment of the server', async () => {
  const response = await fetch('http://localhost/call', { unix: server.socket, method: 'POST', body: JSON.stringify({ input: written(join(project, 'CLAUDE.md'), 'A fact.\n') }) })
  expect({ status: response.status, text: await response.text() }).toEqual({ status: 500, text: 'The rulebook server reads {"input", "environment"}.' })
})
