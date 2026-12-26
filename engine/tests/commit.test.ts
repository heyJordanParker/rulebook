import { expect, setDefaultTimeout, test } from 'bun:test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { check, edit, git, home, lineRule, NOTHING, patternProject, project, rulebook, useProject, write } from './project.ts'

setDefaultTimeout(600_000)
useProject()

test('rulebook check --staged checks each staged file of any kind as the commit records it, and refuses an error only on a line the commit wrote', async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(home, 'config', 'rulebook', 'rules', 'block-console-log.yml'), "description: Don't log to the console.\nlanguage: typescript\nfiles: ['**/*.ts']\nrule:\n  pattern: console.log($$$ARGS)\n")
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\n`)
  git('add', 'CLAUDE.md')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\nNew ${dash} line.\n`)
  write(join(project, 'src', 'app.ts'), 'const a = 1\nconsole.log(a)\n')
  git('add', 'CLAUDE.md', 'src/app.ts')
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\nNew ${dash} line.\nUnstaged ${dash} line.\n`)
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 1,
    stdout: [
      'Commit refused. Fix every error, stage the fix, then commit again.',
      `CLAUDE.md\n  4  error  global/block-em-dashes  Split the sentence at the em dash.\n     > New ${dash} line.`,
      "src/app.ts\n  2  error  global/block-console-log  Don't log to the console.\n     > console.log(a)",
      '2 errors, 0 warnings in 2 files',
      '1 finding in these files was there before this commit. `rulebook check CLAUDE.md` lists it.',
    ].join('\n\n') + '\n',
    stderr: '',
  })
  write(join(project, 'CLAUDE.md'), `# Facts\n\nOld ${dash} line.\nNew line.\n`)
  write(join(project, 'src', 'app.ts'), 'const a = 1\n')
  git('add', 'CLAUDE.md', 'src/app.ts')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 2 files\n\n1 finding in these files was there before this commit. `rulebook check CLAUDE.md` lists it.\n', stderr: '' })
})

test('a manual rule never checks an edit, and checks a commit and a full run', async () => {
  write(join(home, 'config', 'rulebook', 'rules', 'block-todo.ts'), lineRule("Don't leave TODO.", 'TODO', "runs: 'manual', "))
  expect(await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: 'TODO here.\n' })).toEqual(NOTHING)
  write(join(project, 'CLAUDE.md'), 'TODO here.\n')
  git('add', 'CLAUDE.md')
  expect(rulebook(['check', '--staged']).stdout).toBe("Commit refused. Fix every error, stage the fix, then commit again.\n\nCLAUDE.md\n  1  error  global/block-todo  Don't leave TODO.\n     > TODO here.\n\n1 error, 0 warnings in 1 file\n")
  expect((await check(['--skip=agentic'])).stdout).toContain('1  error  global/block-todo')
})

test('rulebook check --staged checks a renamed file against its text at its old path, so its old errors never refuse the rename', async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'a', 'CLAUDE.md'), `Old ${dash} line.\n`)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  git('mv', 'a', 'b')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n\n1 finding in these files was there before this commit. `rulebook check b/CLAUDE.md` lists it.\n', stderr: '' })
})

test("existingErrors: 'error' refuses a commit for an error a staged file already had", async () => {
  const dash = String.fromCharCode(0x2014)
  write(join(project, 'rulebook.config.ts'), "export default { existingErrors: 'error' }\n")
  write(join(project, 'CLAUDE.md'), `Old ${dash} line.\n`)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'CLAUDE.md'), `Old ${dash} line.\nNew line.\n`)
  git('add', 'CLAUDE.md')
  expect(rulebook(['check', '--staged'])).toMatchObject({ code: 1, stdout: expect.stringContaining('1  error  global/block-em-dashes') })
})

test('check --ci fails on each rule weaker than at the base commit, and passes one whose config gives the reason', async () => {
  const git = (...args: string[]) => expect(Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project }).exitCode).toBe(0)
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  write(join(project, 'rules', 'block-git-stash.yml'), "description: Commit instead of stashing.\ncommand: git stash\ninvalid: ['git stash pop']\n")
  write(join(project, 'rules', 'block-todo.yml'), "description: Don't leave TODO.\nfiles: ['**/*.md']\nregex: TODO\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'base')
  git('branch', 'base')
  expect((await check(['--skip=agentic', '--ci=base'])).code).toBe(0)
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, rules: { 'app/block-todo': { severity: 'warn', files: ['docs/**/*.md'] } } }\n")
  write(join(project, 'rules', 'block-git-stash.yml'), "description: Commit instead of stashing.\ncommand: git stash list\n")
  git('commit', '-q', '-am', 'weaken')
  const run = await check(['--skip=agentic', '--ci=base'])
  expect(run.code).toBe(1)
  expect(run.stdout.split('\n').filter((line) => line.includes('rulebook/no-weakening')).map((line) => line.trim().replace(/\s+/g, ' '))).toEqual([
    'error rulebook/no-weakening app/block-git-stash no longer flags the invalid example "git stash pop" it flagged at base. Give the change a reason in the config\'s rules["app/block-git-stash"].reason, or undo it.',
    'error rulebook/no-weakening app/block-todo went from error to warn. Give the change a reason in the config\'s rules["app/block-todo"].reason, or undo it.',
    'error rulebook/no-weakening app/block-todo no longer covers **/*.md. Give the change a reason in the config\'s rules["app/block-todo"].reason, or undo it.',
  ].map((line) => `1 ${line}`))
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' }, rules: { 'app/block-todo': { severity: 'warn', files: ['docs/**/*.md'], reason: 'notes keep TODO lists' }, 'app/block-git-stash': { reason: 'stash pop is how we resume' } } }\n")
  expect((await check(['--skip=agentic', '--ci=base'])).code).toBe(0)
})

test('check --ci fails on a rule that checks fewer roles than at the base commit, and passes one that checks more', async () => {
  const git = (...args: string[]) => expect(Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project }).exitCode).toBe(0)
  const rule = (name: string, roles: string) => patternProject(name, `description: Never push.\ncommand: git push\n${roles}`)
  rule('block-all', '')
  rule('block-some', 'roles: [engineer, analyst]\n')
  rule('block-few', 'roles: [engineer]\n')
  git('add', '-A')
  git('commit', '-q', '-m', 'base')
  git('branch', 'base')
  rule('block-all', 'roles: [engineer]\n')
  rule('block-some', 'roles: [engineer]\n')
  rule('block-few', '')
  git('commit', '-q', '-am', 'weaken')
  const run = await check(['--skip=agentic', '--ci=base'])
  expect(run.code).toBe(1)
  expect(run.stdout.split('\n').filter((line) => line.includes('rulebook/no-weakening')).map((line) => line.replace(/^.*no-weakening\s+/, '').replace(/\. Give.*/, ''))).toEqual(['app/block-all no longer checks every agent', 'app/block-some no longer checks analyst'])
})

const UNPARSED_RULE = "export default {\n  description: 'Say it's done.',\n  files: ['**/*.txt'],\n  create: () => ({}),\n}\n"

const UNPARSED = "rules/block-x.ts\n  2  error  rulebook/syntax-errors  Expected \"}\" but found \"s\"\n     > description: 'Say it's done.',"

test('a rule file with a syntax error refuses the write and the commit at its line, and a check counts it', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  mkdirSync(join(project, 'rules'))
  const rule = join(project, 'rules', 'block-x.ts')
  expect((await edit('Write', { file_path: rule, content: UNPARSED_RULE })).refuse).toBe(`Edit to rules/block-x.ts refused. Fix every error, then edit again.\n\n${UNPARSED.slice(UNPARSED.indexOf('\n') + 1)}`)
  expect(await edit('Write', { file_path: rule, content: UNPARSED_RULE.replace("it's", 'it is') })).toEqual(NOTHING)
  write(rule, UNPARSED_RULE)
  const unloaded = `${rule}: Expected "}" but found "s" at ${rule}:2. The rule app/block-x checks nothing until it loads.`
  expect(await check(['rules/block-x.ts'])).toEqual({ code: 1, stdout: `${UNPARSED}\n\n${unloaded}\n\n1 error, 0 warnings in 1 file\n`, stderr: '' })
  git('add', 'rules/block-x.ts')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 1, stdout: `Commit refused. Fix every error, stage the fix, then commit again.\n\n${UNPARSED}\n\n${unloaded}\n\n1 error, 0 warnings in 1 file\n`, stderr: '' })
})

test('a project whose rule already has a syntax error commits its other files, and an edit may fix one of two errors', async () => {
  write(join(project, 'rulebook.config.ts'), "export default { plugins: { app: './rules' } }\n")
  const rule = write(join(project, 'rules', 'block-x.ts'), `${UNPARSED_RULE}const later = 'it's'\n`)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'CLAUDE.md'), 'Run it.\n')
  git('add', 'CLAUDE.md')
  expect(rulebook(['check', '--staged']).code).toBe(0)
  expect((await edit('Edit', { file_path: rule, old_string: "Say it's done.", new_string: 'Say it is done.' })).refuse).toBeUndefined()
})
