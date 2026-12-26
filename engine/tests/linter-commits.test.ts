import { expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { edit, git, home, NOTHING, project, rulebook, useProject, write } from './project.ts'

setDefaultTimeout(600_000)
useProject()

function magoProject(): string {
  write(join(project, '.gitignore'), 'vendor\nlib/framework\n')
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['mago'] }\n")
  write(join(project, 'mago.toml'), '[source]\npaths = ["src"]\nincludes = ["vendor", "lib/framework"]\n\n[analyzer]\nminimum-fail-level = "Warning"\n')
  write(join(project, 'lib', 'framework', 'functions.php'), '<?php\n\nfunction framework_version(): string\n{\n    return "";\n}\n')
  write(join(project, 'src', 'Total.php'), '<?php\n\necho 1;\n')
  const log = join(home, 'mago.log')
  const mago = write(join(project, 'vendor', 'bin', 'mago'), `#!${process.execPath}
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
appendFileSync(${JSON.stringify(log)}, process.argv[2] + '\\n')
if (existsSync('broken')) {
  console.error('mago crashed')
  process.exit(2)
}
const text = process.argv.includes('--stdin-input') ? readFileSync(0, 'utf8') : readFileSync('src/Total.php', 'utf8')
const missing = (name) => name === 'undefined_call' || (name === 'framework_version' && !existsSync('lib/framework/functions.php'))
const issues = process.argv[2] !== 'analyze' ? [] : text.split('\\n').flatMap((line, index) => [...line.matchAll(/(\\w+)\\(\\);/g)].filter(([, name]) => missing(name)).map(([, name]) => ({ level: 'Warning', code: 'non-existent-function', message: \`Function \\\`\${name}\\\` could not be found.\`, annotations: [{ kind: 'Primary', span: { file_id: { name: 'src/Total.php', size: text.length, file_type: 'Host' }, start: { line: index } } }] })))
console.log(JSON.stringify({ issues }))
process.exit(issues.length === 0 ? 0 : 1)
`)
  chmodSync(mago, 0o755)
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  return log
}

test("mago lints a write and analyzes only a commit, reads each finding's file by the name Mago gives it, refuses each issue at its minimum-fail-level, and analyzes the commit with the folders mago.toml includes", async () => {
  const log = magoProject()
  expect(await edit('Write', { file_path: join(project, 'src', 'Total.php'), content: '<?php\n\nundefined_call();\n' })).toEqual(NOTHING)
  expect(readFileSync(log, 'utf8')).toBe('lint\n')
  write(join(project, 'src', 'Total.php'), '<?php\n\necho framework_version();\n')
  git('add', 'src/Total.php')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  write(join(project, 'src', 'Total.php'), '<?php\n\necho framework_version();\nundefined_call();\n')
  git('add', 'src/Total.php')
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 1,
    stdout: [
      'Commit refused. Fix every error, stage the fix, then commit again.',
      'src/Total.php\n  4  error  mago/non-existent-function  Function `undefined_call` could not be found.\n     > undefined_call();',
      '1 error, 0 warnings in 1 file',
    ].join('\n\n') + '\n',
    stderr: '',
  })
})

test('mago covers the file extensions mago.toml lists in source.extensions, and .php when it lists none', async () => {
  const log = magoProject()
  expect(await edit('Write', { file_path: join(project, 'src', 'Ledger.phtml'), content: 'class Ledger {}\n' })).toEqual(NOTHING)
  expect(existsSync(log)).toBe(false)
  write(join(project, 'mago.toml'), '[source]\npaths = ["src"]\nextensions = ["php", "phtml"]\n')
  expect(await edit('Write', { file_path: join(project, 'src', 'Ledger.phtml'), content: 'class Ledger {}\n' })).toEqual(NOTHING)
  expect(readFileSync(log, 'utf8')).toBe('lint\n')
})

test('a mago.toml that does not parse leaves every other rule checking', async () => {
  magoProject()
  write(join(project, 'mago.toml'), '[source\n')
  expect((await edit('Write', { file_path: join(project, 'CLAUDE.md'), content: `Run it ${String.fromCharCode(0x2014)} now.\n` })).refuse).toContain('global/block-em-dashes')
})

test("programs runs a linter through the project's own command, in the linter's folder, on a write and in a commit's tree", async () => {
  const log = magoProject()
  const wrapper = write(join(project, 'scripts', 'mago'), `#!/bin/sh\necho wrapped >> ${JSON.stringify(log)}\nexec vendor/bin/mago "$@"\n`)
  chmodSync(wrapper, 0o755)
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['mago'], programs: { mago: ['scripts/mago'] } }\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'wrap mago')
  expect(await edit('Write', { file_path: join(project, 'src', 'Total.php'), content: '<?php\n\necho 2;\n' })).toEqual(NOTHING)
  expect(readFileSync(log, 'utf8')).toBe('wrapped\nlint\n')
})

test("rulebook check --staged runs a linter when the commit changes only the linter's config or a baseline it names", async () => {
  const log = magoProject()
  write(join(project, 'mago.toml'), '[source]\npaths = ["src"]\n\n[analyzer]\nbaseline = "mago-baseline.toml"\n')
  write(join(project, 'mago-baseline.toml'), '')
  git('add', '-A')
  git('commit', '-q', '-m', 'baseline')
  writeFileSync(log, '')
  write(join(project, 'mago-baseline.toml'), '# no entries\n')
  git('add', 'mago-baseline.toml')
  expect(rulebook(['check', '--staged']).code).toBe(0)
  expect(readFileSync(log, 'utf8').split('\n').filter((line) => line !== '').sort()).toEqual(['analyze', 'lint'])
})

test("rulebook check --staged shows each error of a linter that failed on HEAD's tree as a warning, and names the failure", async () => {
  magoProject()
  write(join(project, 'broken'), '')
  git('add', 'broken')
  git('commit', '-q', '-m', 'mago fails here')
  git('rm', '-q', 'broken')
  write(join(project, 'src', 'Total.php'), '<?php\n\nundefined_call();\n')
  git('add', 'src/Total.php')
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 0,
    stdout: [
      'src/Total.php\n  3  warning  mago/non-existent-function  Function `undefined_call` could not be found.\n     > undefined_call();',
      'mago did not run on HEAD:mago.toml: it exited 2: mago crashed',
      '0 errors, 1 warning in 2 files',
    ].join('\n\n') + '\n',
    stderr: '',
  })
})
