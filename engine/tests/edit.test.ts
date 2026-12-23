import { expect, setDefaultTimeout, test } from 'bun:test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { agenticRule, calls, check, edit, git, home, lineRule, NOTHING, patternProject, project, rulebook, server, toolCall, useProject, write } from './project.ts'

setDefaultTimeout(60_000)
useProject()

test('an error refuses the edit and names the rule and the line', async () => {
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '# Facts\n\nRun it \u2014 it restows.\n' })
  expect(answer.refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  3  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 it restows.')
})

test('a warning lets the edit land and tells the agent', async () => {
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'It probably works.\n' })
  expect(answer).toEqual({
    note: 'Edit to CLAUDE.md allowed with warnings:\n\n  1  warning  global/block-hedging  Check the claim, then state it.\n     > It probably works.',
    failures: [],
    findings: [{ rule: 'global/block-hedging', line: 1, level: 'warning', message: 'Check the claim, then state it.', quote: 'It probably works.', isExisting: false }],
  })
})

test('a file outside every config files is not checked', async () => {
  expect(await edit('Write', { file_path: join(project, 'notes.md'), content: 'Run it \u2014 now.\n' })).toEqual(NOTHING)
})

test('an error already in the file is a warning, unless existingErrors makes it an error, and the answer counts it in one line', async () => {
  const file = write(join(project, 'CLAUDE.md'), 'Old line \u2014 here.\nSecond line.\n')
  const answer = await edit('Edit', { file_path: file, old_string: 'Second line.', new_string: 'Second line, now edited.' })
  expect(answer.refuse).toBeUndefined()
  expect(answer.note).toBe('Edit to CLAUDE.md allowed with warnings:\n\n1 warning in this file was there before this edit. `rulebook check CLAUDE.md` lists it.')

  write(join(project, 'rulebook.config.ts'), `export default { existingErrors: 'error' }\n`)
  expect((await edit('Edit', { file_path: file, old_string: 'Second line.', new_string: 'Second line, now edited.' })).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n1 error in this file was there before this edit. `rulebook check CLAUDE.md` lists it.')
})

test('an edit that adds one em dash to a file holding 5 old ones refuses with the one new line quoted and the count line', async () => {
  const file = write(join(project, 'CLAUDE.md'), [1, 2, 3, 4, 5].map((step) => `Step ${step} \u2014 old.`).join('\n') + '\nRun it now.\n')
  const answer = await edit('Edit', { file_path: file, old_string: 'Run it now.', new_string: 'Run it \u2014 now.' })
  expect(answer.refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  6  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it \u2014 now.\n\n5 more warnings in this file were there before this edit. `rulebook check CLAUDE.md` lists them.')
  expect(answer.findings).toHaveLength(6)
})

test('a MultiEdit is checked as the file reads after every replacement', async () => {
  const file = write(join(project, 'CLAUDE.md'), 'One.\nTwo.\n')
  const answer = await edit('MultiEdit', { file_path: file, edits: [{ old_string: 'One.', new_string: 'One \u2014 more.' }, { old_string: 'Two.', new_string: 'Two.' }] })
  expect(answer.refuse).toContain('1  error  global/block-em-dashes')
})

const NO_SUPPRESSIONS = `export default { rules: { 'rulebook/no-suppressions': 'error' } }\n`

test('a write that adds an oxlint-disable-next-line comment lands with no config, and is refused once a config turns rulebook/no-suppressions on', async () => {
  const content = '// oxlint-disable-next-line no-debugger\ndebugger\n'
  expect(await edit('Write', { file_path: join(project, 'src', 'app.ts'), content })).toEqual(NOTHING)
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  expect((await edit('Write', { file_path: join(project, 'src', 'app.ts'), content })).refuse).toBe('Edit to src/app.ts refused. Fix every error, then edit again.\n\n  1  error  rulebook/no-suppressions  This comment suppresses oxlint. Fix the code oxlint flags, and remove the comment.\n     > // oxlint-disable-next-line no-debugger')
})

test('an edit elsewhere in a file that already held a suppression comment lands with the existing-findings count line, and rulebook lists the suppression', async () => {
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  const file = write(join(project, 'src', 'app.ts'), '// oxlint-disable-next-line no-debugger\ndebugger\nconst a = 1\n')
  const answer = await edit('Edit', { file_path: file, old_string: 'const a = 1', new_string: 'const a = 2' })
  expect(answer.refuse).toBeUndefined()
  expect(answer.note).toBe('Edit to src/app.ts allowed with warnings:\n\n1 warning in this file was there before this edit. `rulebook check src/app.ts` lists it.')
  expect((await check(['src/app.ts'])).stdout).toBe('src/app.ts\n  1  error  rulebook/no-suppressions  This comment suppresses oxlint. Fix the code oxlint flags, and remove the comment.\n     > // oxlint-disable-next-line no-debugger\n\n1 error, 0 warnings in 1 file\n')
})

test.each([
  ['oxlint', 'app.ts', '// oxlint-disable-next-line no-debugger'],
  ['oxlint', 'app.ts', 'debugger // oxlint-disable-line no-debugger'],
  ['oxlint', 'app.ts', '/* oxlint-disable no-debugger */'],
  ['oxlint', 'app.js', '// eslint-disable-next-line no-debugger'],
  ['oxlint', 'app.js', 'debugger // eslint-disable-line no-debugger'],
  ['oxlint', 'app.js', '/* eslint-disable */'],
  ['biome', 'app.ts', '// biome-ignore lint/suspicious/noDebugger: reason'],
  ['biome', 'app.ts', '// biome-ignore-all lint/suspicious/noDebugger: reason'],
  ['biome', 'app.ts', '// biome-ignore-start lint/suspicious/noDebugger: reason'],
  ['biome', 'style.css', '/* biome-ignore lint/complexity/noImportantStyles: reason */'],
  ['mago', 'app.php', '// @mago-expect lint:no-shorthand-ternary'],
  ['mago', 'app.php', '// @mago-ignore all'],
  ['mago', 'app.php', ' * @mago-ignore analysis:missing-return-statement'],
  ['ruff', 'app.py', 'import os  # noqa: F401'],
  ['ruff', 'app.py', 'import os  # type: ignore # NOQA'],
  ['ruff', 'app.py', '# ruff: noqa'],
  ['ruff', 'app.py', '# flake8: noqa'],
  ['ruff', 'app.py', 'import os  # ruff: ignore[F401]'],
  ['ruff', 'app.py', '# ruff: disable[E501]'],
  ['ruff', 'app.py', '# ruff: file-ignore[F401]'],
  ['shellcheck', 'run.sh', '# shellcheck disable=SC2086'],
  ['shellcheck', 'run.sh', '# shellcheck source=/dev/null disable=SC1091'],
  ['shellcheck', 'deploy', '# shellcheck disable=SC2086'],
  ['stylelint', 'style.css', '/* stylelint-disable */'],
  ['stylelint', 'style.css', 'a { color: pink !important; } /* stylelint-disable-line declaration-no-important */'],
  ['stylelint', 'style.css', '/* stylelint-disable-next-line declaration-no-important */'],
  ['selene', 'init.lua', '-- selene: allow(unused_variable)'],
  ['selene', 'init.lua', '--# selene: allow(unused_variable)'],
])('rulebook/no-suppressions flags a %s suppression in %s: %s', async (linter, name, comment) => {
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  expect((await edit('Write', { file_path: join(project, 'src', name), content: `${comment}\n` })).findings).toEqual([
    { rule: 'rulebook/no-suppressions', line: 1, level: 'error', message: `This comment suppresses ${linter}. Fix the code ${linter} flags, and remove the comment.`, quote: comment, isExisting: false },
  ])
})

test('rulebook/no-suppressions flags neither a comment that ends a suppression nor a Prompt that names one', async () => {
  write(join(project, 'rulebook.config.ts'), NO_SUPPRESSIONS)
  expect(await edit('Write', { file_path: join(project, 'src', 'app.ts'), content: '/* oxlint-enable no-debugger */\n// biome-ignore-end lint/suspicious/noDebugger: reason\n' })).toEqual(NOTHING)
  expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Never write `// oxlint-disable-next-line`.\n' })).toEqual(NOTHING)
})

test("an edit refusal quotes the flagged line, and a finding without a message shows the rule's description", async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), lineRule("Don't write x.", 'x'))
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'Keep it short.\nRun x.\n' })
  expect(answer.refuse).toBe("Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  2  error  global/block-x  Don't write x.\n     > Run x.")
})

test("a rule whose files cover any file checks an edit to it, and a full run lists it, but never a binary file", async () => {
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['**'] } } }\n`)
  const file = write(join(project, 'src', 'app.ts'), "const note = 'Run it now.'\n")
  expect((await edit('Edit', { file_path: file, old_string: 'Run it now.', new_string: 'Run it \u2014 now.' })).refuse).toBe("Edit to src/app.ts refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > const note = 'Run it \u2014 now.'")
  write(file, "const note = 'Run it \u2014 now.'\n")
  writeFileSync(join(project, 'image.bin'), Buffer.from([0, 0xe2, 0x80, 0x94, 0]))
  expect((await check(['--skip=agentic'])).stdout).toBe("src/app.ts\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > const note = 'Run it \u2014 now.'\n\n1 error, 0 warnings in 2 files\n")
})

test('a rule that reads text flags the line it reads in a CLAUDE.md whose frontmatter and comments Claude Code removes', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-x.ts'), `export default { description: "Don't write x.", create: (context) => { context.sourceCode.text.split('\\n').forEach((line, index) => { if (line.includes('x')) context.report({ loc: { start: { line: index + 1, column: line.indexOf('x') } } }) }); return {} } }\n`)
  const answer = await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: '---\ntitle: Rules\n---\n<!-- a maintainer note -->\n\nRun x.\n' })
  expect(answer.refuse).toBe("Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  6  error  global/block-x  Don't write x.\n     > Run x.")
})

test('an edit that writes a line whose text the file already holds elsewhere reports that line as written', async () => {
  const dash = String.fromCharCode(0x2014)
  agenticRule('require-true-facts', 'model: haiku')
  const file = write(join(project, 'CLAUDE.md'), `Run it ${dash} now.\nSecond line.\n`)
  const answer = await edit('Edit', { file_path: file, old_string: 'Second line.', new_string: `Second line.\nRun it ${dash} now.` })
  expect(answer.refuse).toBe(`Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  3  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.\n\n1 more warning in this file was there before this edit. \`rulebook check CLAUDE.md\` lists it.`)
  expect(readFileSync(calls, 'utf8')).toContain('The edit wrote lines 3.')
})

function cpuSeconds(pid: number): number {
  const time = Bun.spawnSync(['ps', '-o', 'time=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' } }).stdout.toString().trim()
  return time.split(':').reduce((total, part) => total * 60 + Number(part), 0)
}

test('a Write that rewrites every line of a 10,000-line file takes under 5 s of processor time, where a full line diff takes 18 s, and counts every line it holds as written', async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), `export default { rules: { 'global/block-em-dashes': { files: ['**'] } } }\n`)
  const lines = (word: string) => [`Run it ${dash} now.`, ...Array.from({ length: 10_000 }, (_, index) => `${word} line ${index}.`)].join('\n')
  const file = write(join(project, 'notes.txt'), lines('Old'))
  const started = cpuSeconds(server.pid)
  const answer = await edit('Write', { file_path: file, content: lines('New') })
  expect(cpuSeconds(server.pid) - started).toBeLessThan(5)
  expect(answer.refuse).toBe(`Edit to notes.txt refused. Fix every error, then edit again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > Run it ${dash} now.`)
})

const LONG_RULE ="export default { description: 'Keep a note under 20 characters.', files: ['**/*.md'], create: ({ sourceCode, previous, report }) => { const { length } = sourceCode.text; if (length >= 20 && length > (previous?.text.length ?? 0)) report({ node: sourceCode.ast }); return {} } }\n"

test('a rule reads the file before the write, so a rule about the whole file refuses only a write that makes it worse', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-long-notes.ts'), LONG_RULE)
  const file = write(join(project, 'notes.md'), 'One two three four five.\n')
  expect(await edit('Edit', { file_path: file, old_string: 'five', new_string: 'six' })).toEqual(NOTHING)
  expect(await edit('Edit', { file_path: file, old_string: 'five', new_string: 'FIVE' })).toEqual(NOTHING)
  expect((await edit('Edit', { file_path: file, old_string: 'five', new_string: 'five six' })).refuse).toContain('1  error  app/block-long-notes  Keep a note under 20 characters.')
  expect((await edit('Write', { file_path: join(project, 'new.md'), content: 'One two three four five.\n' })).refuse).toContain('app/block-long-notes')
  expect((await check(['notes.md'])).stdout).toContain('1  error  app/block-long-notes  Keep a note under 20 characters.')

  git('init', '-q')
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(file, 'One two three.\n')
  git('add', 'notes.md')
  expect(rulebook(['check', '--staged']).code).toBe(0)
  write(file, 'One two three four five six.\n')
  git('add', 'notes.md')
  expect(rulebook(['check', '--staged']).code).toBe(1)
})

test('the call question answers a warning on a Write as a note for the agent', async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), "export default { rules: { 'global/block-em-dashes': 'warn' } }\n")
  expect((await toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content: `Run it ${dash} now.\n` } }))?.note).toContain('1  warning  global/block-em-dashes')
})

test("a rule's fix shows under each finding", async () => {
  patternProject('block-todo', "description: Don't leave TODO.\nfix: Open an issue and link it instead.\nfiles: ['**/CLAUDE.md']\nregex: TODO\n")
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'TODO here.\n' })).refuse).toBe('Edit to CLAUDE.md refused. Fix every error, then edit again.\n\n  1  error  app/block-todo  Don\'t leave TODO.\n     > TODO here.\n     fix: Open an issue and link it instead.')
})

test('the same refusal again in one session says which attempt it is, and a different refusal starts over', async () => {
  const send = async (content: string) => (await toolCall({ tool_name: 'Write', tool_input: { file_path: join(project, 'CLAUDE.md'), content }, session_id: 's1' }))?.refuse ?? ''
  expect(await send('Run it \u2014 now.\n')).toStartWith('Edit to CLAUDE.md refused.')
  expect(await send('Run it \u2014 now.\n')).toStartWith('Refused again (attempt 2) for the same errors.')
  expect(await send('Run it \u2014 now.\n')).toStartWith('Refused again (attempt 3) for the same errors.')
  expect(await send('Go \u2014 there.\n')).toStartWith('Edit to CLAUDE.md refused.')
})
