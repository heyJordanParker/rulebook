import { expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { agenticRule, BUN, check, home, lineRule, project, rulebook, useProject, write } from './project.ts'

setDefaultTimeout(120_000)
useProject()

type Row = { readonly rule: string; readonly count: number; readonly total: number; readonly waited: number; readonly min: number; readonly max: number }

type Profile = { readonly total: number; readonly waited: number; readonly rows: readonly Row[] }

const STATIC_RULES = ['first', 'second', 'third']

// What claude prints for a question, a tool call after 3 s, 5 s in that tool, and an answer after 1 s more.
const CONVERSATION = [
  { type: 'user', timestamp: '2026-12-26T04:00:00.000Z' },
  { type: 'assistant', timestamp: '2026-12-26T04:00:03.000Z' },
  { type: 'user', timestamp: '2026-12-26T04:00:08.000Z' },
  { type: 'assistant', timestamp: '2026-12-26T04:00:09.000Z' },
]

function answer(events: readonly object[] = []): string {
  return [...events, { type: 'result', is_error: false, structured_output: { findings: [] } }].map((event) => `echo '${JSON.stringify(event)}'`).join('\n')
}

function program(name: string, script: string): string {
  const file = write(join(home, 'bin', name), `#!/bin/sh\n${script}\n`)
  chmodSync(file, 0o755)
  return file
}

function working(milliseconds: number): string {
  return `'${BUN}' -e 'const start = process.cpuUsage().user; while (process.cpuUsage().user - start < ${milliseconds * 1000});'`
}

function workingRule(name: string, milliseconds: number, after = ''): void {
  write(join(project, 'rules', `${name}.ts`), `import { appendFileSync } from 'node:fs'\n${lineRule('Say done.', 'todo', "files: ['**/*.sh'], ").replace('create: (context) => {', `create: (context) => { const used = () => { const { user, system } = process.threadCpuUsage(); return user + system }; const start = used(); while (used() - start < ${milliseconds * 1000}); ${after};`)}`)
}

function config(rules: readonly string[], linters: readonly string[] = [], extra = ''): void {
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, linters: ${JSON.stringify(linters)}, rules: { ${rules.map((rule) => `'${rule}': 'error'`).join(', ')}${extra} } }\n`)
  write(join(project, 'a.sh'), '#!/bin/sh\necho todo\n')
}

async function profileOf(claude?: string, extra?: Readonly<Record<string, string>>): Promise<Profile> {
  const { stdout, stderr } = await check(['--profile-rules', '--reporter=json', 'a.sh'], claude, project, extra)
  expect(stderr).toBe('')
  return JSON.parse(stdout).profile
}

function rowOf({ rows }: Profile, rule: string): Row {
  return rows.find((row) => row.rule === rule)!
}

// Static rules of 200 ms run while the model's answer is held back. ps lets it go at its fourth look after the last of them.
function heldBack(rules: readonly string[]): string {
  const [ended, looks, held] = ['ended', 'looks', 'held'].map((name) => join(home, name)) as [string, string, string]
  Bun.spawnSync(['mkfifo', held])
  write(ended, '')
  write(looks, '')
  for (const name of rules) workingRule(name, 200, `appendFileSync(${JSON.stringify(ended)}, 'ended\\n')`)
  program('ps', `if [ "$(wc -l < '${ended}')" -ge ${rules.length} ]; then
  echo look >> '${looks}'
  if [ "$(wc -l < '${looks}')" -eq 4 ]; then (echo go > '${held}') > /dev/null 2>&1 & fi
fi
exec /bin/ps "$@"`)
  return held
}

function expectOwnWork(profile: Profile): void {
  for (const name of STATIC_RULES) {
    const { total, waited } = rowOf(profile, `app/${name}`)
    expect(total).toBeWithin(200, 300)
    expect(waited).toBe(0)
  }
}

test('rulebook check --profile-rules adds the time of each rule, linter, and step under the same findings, the slowest first', async () => {
  program('shellcheck', `cat > /dev/null\necho '{"comments":[]}'`)
  config(['app/slow', 'app/fast'], ['shellcheck'])
  workingRule('slow', 120)
  workingRule('fast', 0)
  const plain = await check(['a.sh'])
  const { code, stdout } = await check(['--profile-rules', 'a.sh'])
  expect(code).toBe(1)
  expect(stdout.startsWith(plain.stdout.trimEnd())).toBe(true)
  const lines = stdout.slice(plain.stdout.length).trim().split('\n')
  expect(lines[0]).toMatch(/^Rule time \(\d+ms in all, [\d.]+ms of it waits\)$/)
  expect(lines[1]?.trim().split(/ +/)).toEqual(['total', 'avg', 'min', 'max', 'waited', 'count', 'rule'])
  const rows = lines.slice(2).map((line) => line.trim().split(/ {2,}/))
  const named = rows.map((row) => row[6])
  expect(named).toEqual(expect.arrayContaining(['app/slow', 'app/fast', 'shellcheck', 'rulebook: everything else']))
  expect(named.indexOf('app/slow')).toBeLessThan(named.indexOf('app/fast'))
  const totals = rows.map(([total = '']) => Number.parseFloat(total))
  expect(totals).toEqual(totals.toSorted((a, b) => b - a))
})

test('the rows of the table add up to its total, in the server and in a fresh run', async () => {
  program('shellcheck', `cat > /dev/null\n${working(50)}\necho '{"comments":[]}'`)
  config(['app/slow'], ['shellcheck'])
  workingRule('slow', 50)
  const fresh = JSON.parse(rulebook(['check', '--profile-rules', '--reporter=json', 'a.sh']).stdout).profile
  for (const { total, waited, rows } of [await profileOf(), fresh] as readonly Profile[]) {
    expect(rows.reduce((sum, row) => sum + row.total, 0)).toBeCloseTo(total, 3)
    expect(rows.reduce((sum, row) => sum + row.waited, 0)).toBeCloseTo(waited, 3)
  }
})

test('rulebook check --profile-rules times one write', () => {
  config(['app/slow'])
  workingRule('slow', 120)
  const { code, stdout } = rulebook(['check', '--profile-rules', '--stdin-file-path=a.sh'], 'echo done\n')
  expect(code).toBe(0)
  expect(stdout).toMatch(/\n +\d+ms +\d+ms +\d+ms +\d+ms +0\.00ms +1 {2}app\/slow\n/)
})

test('a rule that works for 100 ms shows 100 ms and no wait while other programs keep every processor busy', async () => {
  config(['app/slow'])
  workingRule('slow', 100)
  const others = Array.from({ length: availableParallelism() * 2 }, () => Bun.spawn(['/bin/sh', '-c', 'while :; do :; done']))
  try {
    const { total, waited } = rowOf(await profileOf(), 'app/slow')
    expect(total).toBeWithin(100, 200)
    expect(waited).toBe(0)
  } finally {
    for (const other of others) other.kill('SIGKILL')
    await Promise.all(others.map(({ exited }) => exited))
  }
})

test("a linter shows the work of its own program, and the rule beside it shows none of it", async () => {
  program('shellcheck', `cat > /dev/null\n${working(200)}\necho '{"comments":[]}'`)
  config(['app/fast'], ['shellcheck'])
  workingRule('fast', 0)
  const profile = await profileOf()
  expect(rowOf(profile, 'shellcheck').total - rowOf(profile, 'shellcheck').waited).toBeGreaterThanOrEqual(200)
  expect(rowOf(profile, 'app/fast').total).toBeLessThan(50)
})

test('a linter whose program waits shows that wait under waited', async () => {
  config(['app/fast'], ['shellcheck'])
  workingRule('fast', 0)
  const held = heldBack([])
  program('shellcheck', `cat > /dev/null\ncat '${held}' > /dev/null\necho '{"comments":[]}'`)
  const profile = await profileOf()
  expect(rowOf(profile, 'shellcheck').waited).toBeGreaterThanOrEqual(200)
})

test('a rule that asks Jev beside static rules shows its wait and none of their work', async () => {
  config(STATIC_RULES.map((name) => `app/${name}`))
  const held = heldBack(STATIC_RULES)
  agenticRule('names-are-clear', "model: jev\nfiles: ['**/*.sh']")
  write(join(home, '.local', 'share', 'cmod', 'programs', 'cmod'), '#!/bin/sh\necho key\n')
  chmodSync(join(home, '.local', 'share', 'cmod', 'programs', 'cmod'), 0o755)
  const jev = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    idleTimeout: 0,
    async fetch(request) {
      const { questions } = (await request.json()) as { readonly questions: Readonly<Record<string, unknown>> }
      await Bun.spawn(['cat', held], { stdout: 'ignore' }).exited
      return Response.json({ answers: Object.fromEntries(Object.keys(questions).map((name) => [name, { noul: 1 }])) })
    },
  })
  try {
    const profile = await profileOf(undefined, { JEV_BASE_URL: `http://127.0.0.1:${jev.port}` })
    const { total, waited } = rowOf(profile, 'global/names-are-clear')
    expect(waited).toBeGreaterThanOrEqual(200)
    expect(total - waited).toBeLessThan(50)
    expectOwnWork(profile)
  } finally {
    await jev.stop(true)
  }
})

test('a rule that asks Claude beside static rules shows the time its model took to answer and none of their work', async () => {
  config(STATIC_RULES.map((name) => `app/${name}`))
  for (const name of STATIC_RULES) workingRule(name, 200)
  agenticRule('names-are-clear', "files: ['**/*.sh']")
  const profile = await profileOf(program('claude', answer(CONVERSATION)))
  const { total, waited } = rowOf(profile, 'global/names-are-clear')
  expect(waited).toBe(4000)
  expect(total - waited).toBeLessThan(50)
  expectOwnWork(profile)
})

test('a rule whose claude only works shows that work and no wait', async () => {
  config(['app/fast'])
  workingRule('fast', 0)
  agenticRule('names-are-clear', "files: ['**/*.sh']")
  const { total, waited } = rowOf(await profileOf(program('claude', `${working(300)}\n${answer()}`)), 'global/names-are-clear')
  expect(total).toBeGreaterThanOrEqual(300)
  expect(waited).toBe(0)
})
