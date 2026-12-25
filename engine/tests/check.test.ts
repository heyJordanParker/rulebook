import { expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync } from 'node:fs'
import { join } from 'node:path'
import { check, home, lineRule, project, rulebook, useProject, write } from './project.ts'

setDefaultTimeout(60_000)
useProject()

test('rulebook check --stdin-file-path=@reply checks a reply with each rule whose files cover @reply, and its refusal quotes the line', async () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['**', '@reply'] }, 'global/block-hedging': { files: ['**'] } } }\n`)
  const refusal = 'Reply refused. Fix every error, then write the whole reply again.\n\n  2  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n'
  expect(rulebook(['check', '--stdin-file-path=@reply'], 'It probably works.\nRun it \u2014 now.')).toEqual({ code: 1, stdout: refusal, stderr: '' })
  expect(JSON.parse(rulebook(['check', '--stdin-file-path=@reply', '--reporter=json'], 'It probably works.\nRun it \u2014 now.').stdout)).toEqual({
    reports: [{ path: '@reply', failures: [], findings: [{ rule: 'global/block-em-dashes', line: 2, level: 'error', message: 'Split the sentence at the em dash.', quote: 'Run it \u2014 now.', isExisting: false }] }],
    failures: [],
  })
})

test('rulebook check --stdin-file-path checks any @-name with the rules whose files cover it, with no config naming the message, and a file as the text it will hold', async () => {
  const dash = String.fromCharCode(0x2014)
  expect(rulebook(['check', '--stdin-file-path=@inbox/proposal/x.md'], `Run it ${dash} now.`)).toEqual({ code: 0, stdout: '', stderr: '' })

  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['@inbox/**'] }, 'global/block-hedging': { files: ['**'] } } }\n`)
  expect(rulebook(['check', '--stdin-file-path=@inbox/proposal/x.md'], `Run it ${dash} probably.`)).toEqual({ code: 1, stdout: `Inbox refused. Fix every error, then send it again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} probably.\n`, stderr: '' })
  expect(rulebook(['check', '--stdin-file-path=notes.md'], 'It probably works.\n')).toEqual({ code: 0, stdout: 'Edit to notes.md allowed with warnings:\n\n  1  warning  global/block-hedging  Check the claim, then state it.\n     > It probably works.\n', stderr: '' })
})

test('rulebook names its commands and refuses one it does not have', async () => {
  expect(rulebook([]).stdout).toContain('rulebook check --staged')
  expect(rulebook(['lint'])).toEqual({ code: 2, stdout: '', stderr: 'rulebook: lint is not a rulebook command. `rulebook --help` lists them.\n' })
  expect(rulebook(['check', '--staged', 'CLAUDE.md'])).toEqual({ code: 2, stdout: '', stderr: 'rulebook: rulebook check takes files, --staged, --stdin-file-path, or --ci, one at a time.\n' })
})

test('a full run lists each flagged file in a registered message folder by its @-name', async () => {
  const items = join(home, 'inbox-items')
  write(join(project, 'rulebook.config.ts'), `export default { messages: { inbox: { folder: '${items}' } }, rules: { 'global/block-em-dashes': { files: ['@inbox/**'] } } }\n`)
  write(join(items, 'proposal', 'a.md'), 'Run it \u2014 now.\n')
  write(join(items, 'report', 'b.md'), 'Run it now.\n')
  expect((await check(['--skip=agentic'])).stdout).toBe('@inbox/proposal/a.md\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n1 error, 0 warnings in 2 files\n')
})

test('rulebook check --profile-rules adds the time of each rule, linter, and step under the same findings, the slowest first', async () => {
  const program = write(join(home, 'bin', 'shellcheck'), `#!/bin/sh\ncat > /dev/null\necho '{"comments":[]}'\n`)
  chmodSync(program, 0o755)
  write(join(project, 'rulebook.config.ts'), `export default { plugins: { app: './rules' }, linters: ['shellcheck'], rules: { 'app/slow': 'error', 'app/fast': 'error' }, files: ['**/*.sh'] }\n`)
  write(join(project, 'rules', 'slow.ts'), lineRule('Say done.', 'todo', "files: ['**/*.sh'], ").replace('create: (context) => {', 'create: (context) => { Bun.sleepSync(120);'))
  write(join(project, 'rules', 'fast.ts'), lineRule('Say now.', 'later', "files: ['**/*.sh'], "))
  write(join(project, 'a.sh'), '#!/bin/sh\necho todo\n')
  const plain = await check(['--skip=agentic', 'a.sh'])
  const { code, stdout } = await check(['--skip=agentic', '--profile-rules', 'a.sh'])
  expect(code).toBe(1)
  expect(stdout.startsWith(plain.stdout.trimEnd())).toBe(true)
  const lines = stdout.slice(plain.stdout.length).trim().split('\n')
  expect(lines[0]).toMatch(/^Rule execution time \(\d+ms in all\)$/)
  const rows = lines.slice(2).map((line) => line.trim().split(/ {2,}/))
  const named = rows.map((row) => row[5])
  expect(named).toEqual(expect.arrayContaining(['app/slow', 'app/fast', 'shellcheck', 'rulebook: everything else']))
  expect(named.indexOf('app/slow')).toBeLessThan(named.indexOf('app/fast'))
  const totals = rows.map(([total = '']) => Number.parseFloat(total))
  expect(totals).toEqual(totals.toSorted((a, b) => b - a))

  const { profile, reports } = JSON.parse((await check(['--skip=agentic', '--profile-rules', '--reporter=json', 'a.sh'])).stdout)
  expect(reports).toEqual(JSON.parse((await check(['--skip=agentic', '--reporter=json', 'a.sh'])).stdout).reports)
  const slow = profile.rows.find((row: { rule: string }) => row.rule === 'app/slow')
  expect(slow).toMatchObject({ count: 1 })
  expect(slow.total).toBeGreaterThanOrEqual(120)
  expect(profile.total).toBeGreaterThanOrEqual(profile.rows[0].total)

  const fresh = JSON.parse(rulebook(['check', '--skip=agentic', '--profile-rules', '--reporter=json', 'a.sh']).stdout).profile
  expect(fresh.rows.find((row: { rule: string }) => row.rule === 'app/fast').total).toBeLessThan(120)
})

test('rulebook check --profile-rules times one write', () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, rules: { 'app/slow': 'error' } }\n")
  write(join(project, 'rules', 'slow.ts'), lineRule('Say done.', 'todo', "files: ['**/*.sh'], ").replace('create: (context) => {', 'create: (context) => { Bun.sleepSync(120);'))
  const { code, stdout } = rulebook(['check', '--profile-rules', '--stdin-file-path=a.sh'], 'echo done\n')
  expect(code).toBe(0)
  expect(stdout).toMatch(/^Rule execution time \(\d+ms in all\)\n +total +avg +min +max +count +rule\n/)
  expect(stdout).toMatch(/\n +\d+ms +\d+ms +\d+ms +\d+ms +1 {2}app\/slow\n/)
})
