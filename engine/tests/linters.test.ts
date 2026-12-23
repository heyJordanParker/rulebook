import { expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { edit, existingLineLands, home, NO_LINTERS_PATH, OWN_OXLINT, OWN_TSC, project, rulebook, useLinterProject, withLinters, write } from './linter-project.ts'

setDefaultTimeout(120_000)
useLinterProject()

test('a project with .oxlintrc.json and no rulebook config runs no linter on a write that breaks an oxlint rule', () => {
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' })).toEqual({ failures: [], findings: [] })
})

test("linters: ['oxlint'] refuses a write with rulebook's own oxlint when the project has none installed", () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' }, NO_LINTERS_PATH)
  expect(answer.refuse).toStartWith('Edit to src/app.ts refused. Fix every error, then edit again.\n\n  2  error  oxlint/no-unused-vars  Variable \'unused\' is declared but never used.')
  expect(answer.refuse).toContain('> const unused = 1')
})

test("linters: ['oxlint'] runs the project's own oxlint when its node_modules holds one", () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const ran = join(home, 'project-oxlint-ran')
  write(join(project, 'node_modules', 'oxlint', 'bin', 'oxlint'), `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(ran)}, '')\nawait import(${JSON.stringify(OWN_OXLINT)})\n`)
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' })
  expect(answer.refuse).toContain('2  error  oxlint/no-unused-vars')
  expect(existsSync(ran)).toBe(true)
})

test('oxlint lets a write land with a warning when the violation was already in the file', () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const file = write(join(project, 'src', 'app.ts'), 'export function total(): number {\n  const unused = 1\n  return 2\n}\n')
  existingLineLands(file, 'return 2', 'return 3', 'oxlint/no-unused-vars')
})

test('oxlint names its plugin rules the way .oxlintrc.json does', () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "plugins": ["typescript"], "rules": { "typescript/no-explicit-any": "error" } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const total = (value: any): number => value\n' })
  expect(answer.findings).toContainEqual(expect.objectContaining({ rule: 'oxlint/typescript/no-explicit-any', line: 1, level: 'error' }))
})

test("oxlint reads an oxlint.config.ts and runs its JS plugin's rules on a write's pending text and in a full run", () => {
  withLinters('oxlint')
  write(join(project, 'oxlint.config.ts'), "export default { jsPlugins: ['./plugin.ts'], rules: { 'demo/no-foo': 'error' } }\n")
  write(join(project, 'plugin.ts'), "export default { meta: { name: 'demo' }, rules: { 'no-foo': { create: (context) => ({ Identifier: (node) => node.name === 'foo' && context.report({ node, message: 'Name it something other than foo.' }) }) } } }\n")
  const file = write(join(project, 'src', 'app.ts'), 'export const total = 2\n')
  expect(edit('Edit', { file_path: file, old_string: 'export const total = 2', new_string: 'export const total = 2\nexport const foo = 1' }).findings).toEqual([expect.objectContaining({ rule: 'oxlint/demo/no-foo', line: 2, level: 'error' })])
  write(file, 'export const total = 2\nexport const foo = 1\n')
  expect(rulebook(['check']).stdout).toBe('src/app.ts\n  2  error  oxlint/demo/no-foo  Name it something other than foo.\n     > export const foo = 1\n\n1 error, 0 warnings in 1 file\n')
})

test('the pending text is linted, not the file on disk', () => {
  withLinters('oxlint')
  write(join(project, '.oxlintrc.json'), '{ "rules": { "no-unused-vars": "error" } }\n')
  const file = write(join(project, 'src', 'app.ts'), 'export function total(): number {\n  return 2\n}\n')
  expect(rulebook(['check']).stdout).toBe('0 errors, 0 warnings in 0 files\n')
  const answer = edit('Edit', { file_path: file, old_string: '  return 2', new_string: '  const unused = 1\n  return 2' })
  expect(answer.refuse).toContain('2  error  oxlint/no-unused-vars')
})

test('linters in a config is a list of linter names, and any other shape fails the config', () => {
  write(join(project, 'rulebook.config.ts'), "export default { linters: { oxlint: 'off' } }\n")
  const run = rulebook(['check', '--stdin-file-path=src/app.ts'], 'export const total = 2\n')
  expect(run.stderr).toBe(`rulebook: ${join(project, 'rulebook.config.ts')}: linters is a list of the linters to run, such as ['oxlint', 'biome']. The linters are mago, oxlint, biome, stylelint, ruff, selene, shellcheck, pint, sharp, tsc.\n`)
  expect(run.code).toBe(2)
})

test("linters: ['oxlint'] with no .oxlintrc.json runs oxlint's default rules on a write", () => {
  withLinters('oxlint')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  debugger\n  return 2\n}\n' })
  expect(answer.failures).toEqual([])
  expect(answer.findings).toEqual([expect.objectContaining({ rule: 'oxlint/no-debugger', line: 2, level: 'warning' })])
})

test("a linter's note-level finding, such as shellcheck's info, reaches the edit answer as a warning", () => {
  withLinters('shellcheck')
  const answer = edit('Write', { file_path: join(project, 'run.sh'), content: '#!/bin/sh\necho $1\n' })
  expect(answer.refuse).toBeUndefined()
  expect(answer.findings).toEqual([expect.objectContaining({ rule: 'shellcheck/SC2086', line: 2, level: 'warning', isExisting: false })])
  expect(answer.note).toStartWith('Edit to run.sh allowed with warnings:\n\n  2  warning  shellcheck/SC2086  Double quote to prevent globbing and word splitting.')
})

test('biome refuses a write that adds a new violation', () => {
  withLinters('biome')
  write(join(project, 'biome.json'), '{ "linter": { "rules": { "suspicious": { "noDebugger": "error" } } } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  debugger\n  return 2\n}\n' })
  expect(answer.refuse).toContain('2  error  biome/suspicious/noDebugger')
})

test('biome lets a write land with a warning when the violation was already in the file', () => {
  withLinters('biome')
  write(join(project, 'biome.json'), '{ "linter": { "rules": { "suspicious": { "noDebugger": "error" } } } }\n')
  const file = write(join(project, 'src', 'app.ts'), 'export function total(): number {\n  debugger\n  return 2\n}\n')
  existingLineLands(file, 'return 2', 'return 3', 'biome/suspicious/noDebugger')
})

test("biome checks a write's formatting and import order the way biome check does, and a full run gives the same findings", () => {
  withLinters('biome')
  write(join(project, 'biome.json'), '{ "formatter": { "indentStyle": "space" } }\n')
  const file = join(project, 'src', 'app.ts')
  const text = 'import { z } from "./z";\nimport { a } from "./a";\n\nexport const total   =  a + z;\n'
  const found = edit('Write', { file_path: file, content: text }).findings.map(({ rule, line, level }) => ({ rule, line, level }))
  write(file, text)
  const run = rulebook(['check'])
  expect(found).toEqual([
    { rule: 'biome/assist/source/organizeImports', line: 1, level: 'error' },
    { rule: 'biome/format', line: 4, level: 'error' },
  ])
  expect(run.stdout).toContain('1  error  biome/assist/source/organizeImports')
  expect(run.stdout).toContain("4  error  biome/format                         The file breaks Biome's formatting, and Biome's first change is on this line.")
})

test("stylelint and oxlint flag a disable comment that disables nothing when their configs ask for it, on a write and in a full run", () => {
  withLinters('stylelint', 'oxlint')
  write(join(project, 'stylelint.config.mjs'), "export default { reportNeedlessDisables: true, rules: { 'color-no-invalid-hex': true } }\n")
  write(join(project, '.oxlintrc.json'), '{ "options": { "reportUnusedDisableDirectives": "error" }, "rules": { "no-debugger": "error" } }\n')
  const css = join(project, 'src', 'app.css')
  const ts = join(project, 'src', 'app.ts')
  const cssText = '/* stylelint-disable-next-line color-no-invalid-hex */\na {\n  color: #fff;\n}\n'
  const tsText = '// oxlint-disable-next-line no-debugger\nexport const total = 1\n'
  const rules = (path: string, content: string) => edit('Write', { file_path: path, content }).findings.map(({ rule, level }) => `${level} ${rule}`)
  const written = [...rules(css, cssText), ...rules(ts, tsText)]
  write(css, cssText)
  write(ts, tsText)
  const run = rulebook(['check'])
  expect({ written, run: run.stdout }).toEqual({ written: expect.arrayContaining([expect.stringMatching(/^error stylelint\//), expect.stringMatching(/^error oxlint\//)]), run: expect.stringContaining('2 errors') })
})

test("biome leaves a file its files.includes leaves out", () => {
  withLinters('biome')
  write(join(project, 'biome.json'), '{ "files": { "includes": ["**", "!src/generated.ts"] }, "linter": { "rules": { "suspicious": { "noDebugger": "error" } } } }\n')
  expect(edit('Write', { file_path: join(project, 'src', 'generated.ts'), content: 'debugger\n' })).toEqual({ failures: [], findings: [] })
})

test('stylelint refuses a write that adds a new violation', () => {
  withLinters('stylelint')
  write(join(project, 'stylelint.config.mjs'), "export default { rules: { 'color-no-invalid-hex': true } }\n")
  const answer = edit('Write', { file_path: join(project, 'src', 'app.css'), content: 'a {\n  color: #ggg;\n}\n' })
  expect(answer.refuse).toContain('2  error  stylelint/color-no-invalid-hex  Invalid hex color "#ggg"')
})

test('stylelint lets a write land with a warning when the violation was already in the file', () => {
  withLinters('stylelint')
  write(join(project, 'stylelint.config.mjs'), "export default { rules: { 'color-no-invalid-hex': true } }\n")
  const file = write(join(project, 'src', 'app.css'), 'a {\n  color: #ggg;\n}\n')
  existingLineLands(file, '}', '  margin: 0;\n}', 'stylelint/color-no-invalid-hex')
})

test('ruff refuses a write that adds a new violation', () => {
  withLinters('ruff')
  write(join(project, 'pyproject.toml'), '[project]\nname = "probe"\n\n[tool.ruff]\n')
  const answer = edit('Write', { file_path: join(project, 'app.py'), content: 'def total():\n    unused = 1\n    return 2\n' })
  expect(answer.refuse).toContain('2  error  ruff/F841  Local variable `unused` is assigned to but never used')
})

test('ruff lets a write land with a warning when the violation was already in the file', () => {
  withLinters('ruff')
  write(join(project, 'ruff.toml'), '')
  const file = write(join(project, 'app.py'), 'def total():\n    unused = 1\n    return 2\n')
  existingLineLands(file, 'return 2', 'return 3', 'ruff/F841')
})

test('shellcheck refuses a write that adds a new violation', () => {
  withLinters('shellcheck')
  const answer = edit('Write', { file_path: join(project, 'run.sh'), content: '#!/bin/bash\nfor name in $@; do\n  echo "$name"\ndone\n' })
  expect(answer.refuse).toContain('2  error  shellcheck/SC2068  Double quote array expansions to avoid re-splitting elements.')
})

test('shellcheck lets a write land with a warning when the violation was already in the file', () => {
  withLinters('shellcheck')
  const file = write(join(project, 'bin', 'run'), '#!/bin/sh\nfor name in $@; do\n  echo "$name"\ndone\n')
  existingLineLands(file, '  echo "$name"', '  printf \'%s\\n\' "$name"', 'shellcheck/SC2068')
})

test('mago is not installed here, so a write it covers lands with the missing-program failure', () => {
  withLinters('mago')
  write(join(project, 'mago.toml'), 'php-version = "8.4"\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'Total.php'), content: '<?php\n\necho 1;\n' }, NO_LINTERS_PATH)
  expect(answer.refuse).toBeUndefined()
  expect(answer.failures).toEqual([`mago did not run on src/Total.php: linters names mago, but no mago program is installed: there is no vendor/bin/mago in ${project} or a folder above it and no mago on PATH. Install mago, or take mago out of linters in rulebook.config.ts.`])
  expect(answer.note).toStartWith('Edit to src/Total.php allowed, but not every rule checked it:')
})

test("sharp checks a .sharp write's pending text as PHP#'s stdin build, and refuses it on each error in the written file", () => {
  withLinters('sharp')
  write(join(project, 'composer.json'), '{ "require": { "heyjordanparker/php-sharp-composer": "0.24.26" } }\n')
  const asked = join(home, 'sharp-args')
  const issue = { level: 'Error', code: 'invalid-return-statement', message: 'Invalid return statement.', annotations: [{ kind: 'Primary', span: { file_id: { name: 'app/Total.sharp' }, start: { line: 1 } } }] }
  const elsewhere = { level: 'Error', code: 'law-unproven', message: 'The law is not proven.', annotations: [{ kind: 'Primary', span: { file_id: { name: 'app/Module.sharp' }, start: { line: 0 } } }] }
  const sharp = write(join(project, 'vendor', 'bin', 'sharp'), `#!/bin/sh\necho "$@" > ${asked}\nif grep -q '"one"'; then echo '${JSON.stringify({ issues: [issue, elsewhere] })}'; exit 1; fi\necho '${JSON.stringify({ issues: [elsewhere] })}'\n`)
  Bun.spawnSync(['chmod', '+x', sharp])
  const file = join(project, 'app', 'Total.sharp')
  expect(edit('Write', { file_path: file, content: 'class Total {\n  public int total() => 1;\n}\n' })).toEqual({ failures: [], findings: [] })
  expect(readFileSync(asked, 'utf8')).toBe('build --stdin-input app/Total.sharp --reporting-format json\n')
  expect(edit('Write', { file_path: file, content: 'class Total {\n  public int total() => "one";\n}\n' }).refuse).toBe('Edit to app/Total.sharp refused. Fix every error, then edit again.\n\n  2  error  sharp/invalid-return-statement  Invalid return statement.\n     > public int total() => "one";')
})

test('a sharp that refuses to run, such as one older than the project pins, lands the write with its refusal as a failure', () => {
  withLinters('sharp')
  write(join(project, 'composer.json'), '{ "require": { "heyjordanparker/php-sharp-composer": "0.24.26" } }\n')
  const sharp = write(join(project, 'vendor', 'bin', 'sharp'), "#!/bin/sh\necho 'error: this project pins PHP# 0.24.26, and this sharp is 0.16.54. Install sharp 0.24.26.' >&2\nexit 1\n")
  Bun.spawnSync(['chmod', '+x', sharp])
  const answer = edit('Write', { file_path: join(project, 'app', 'Total.sharp'), content: 'class Total {}\n' })
  expect(answer.refuse).toBeUndefined()
  expect(answer.failures).toEqual(['sharp did not run on app/Total.sharp: it exited 1 and reported no issues: error: this project pins PHP# 0.24.26, and this sharp is 0.16.54. Install sharp 0.24.26.'])
})

test('selene is not installed here, so a write it covers lands with the missing-program failure', () => {
  withLinters('selene')
  write(join(project, 'selene.toml'), 'std = "lua51"\n')
  const answer = edit('Write', { file_path: join(project, 'init.lua'), content: 'local unused = 1\n' }, NO_LINTERS_PATH)
  expect(answer.refuse).toBeUndefined()
  expect(answer.failures).toEqual([`selene did not run on init.lua: linters names selene, but no selene program is installed: there is no selene on PATH. Install selene, or take selene out of linters in rulebook.config.ts.`])
})

test("tsc's hints and suggestions, such as an unused variable, never reach a write", () => {
  withLinters('tsc')
  write(join(project, 'tsconfig.json'), '{ "compilerOptions": { "strict": true } }\n')
  write(join(project, 'node_modules', 'typescript', 'bin', 'tsc'), `await import(${JSON.stringify(OWN_TSC)})\n`)
  expect(edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export function total(): number {\n  const unused = 1\n  return 2\n}\n' })).toEqual({ failures: [], findings: [] })
})
