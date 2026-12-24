import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { ask, ASK, EM_DASH, environment, MAIN, project, rulebook, useServer, write, written } from './served-project.ts'
import { BUN } from './project.ts'

setDefaultTimeout(120_000)
useServer()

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
    const run = Bun.spawnSync([BUN, MAIN, 'check', ...args], { cwd: project, stdin: new Blob([stdin]), env: environment })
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
