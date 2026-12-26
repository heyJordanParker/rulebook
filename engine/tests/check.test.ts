import { expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync } from 'node:fs'
import { join } from 'node:path'
import { check, home, lineRule, project, rulebook, useProject, write } from './project.ts'

setDefaultTimeout(600_000)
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

