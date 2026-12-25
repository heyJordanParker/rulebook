import { expect, setDefaultTimeout, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { edit, existingLineLands, home, NO_LINTERS_PATH, OWN_TSC, project, rulebook, useLinterProject, withLinters, write } from './linter-project.ts'

setDefaultTimeout(120_000)
useLinterProject()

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
  expect(run.stderr).toBe(`rulebook: ${join(project, 'rulebook.config.ts')}: linters is a list of the linters to run, such as ['bun', 'ruff']. The linters are bun, mago, oxlint, biome, stylelint, ruff, selene, shellcheck, pint, sharp, tsc.\n`)
  expect(run.code).toBe(2)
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

test('biome reads the config a write is checked with, the configs and plugins it names included', () => {
  withLinters('biome')
  write(join(project, 'config', 'base.json'), '{ "formatter": { "enabled": false }, "linter": { "rules": { "suspicious": { "noDebugger": "error" } } } }\n')
  write(join(project, 'config', 'no-eval.grit'), 'language js\n\n`eval($_)` as $call where { register_diagnostic(span = $call, message = "No eval here.") }\n')
  write(join(project, 'biome.json'), '{ "extends": ["./config/base.json"], "plugins": ["./config/no-eval.grit"] }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'debugger;\neval("2");\n' })
  expect(answer.failures).toEqual([])
  expect(answer.findings.map(({ rule, line }) => `${line} ${rule}`)).toEqual(expect.arrayContaining(['1 biome/suspicious/noDebugger', '2 biome/plugin']))
})

test("biome refuses a write that closes an import loop, through a tsconfig path too, when the project's config turns that rule on", () => {
  withLinters('biome')
  const config = (level: string): string => `{ "formatter": { "enabled": false }, "linter": { "rules": { "suspicious": { "noImportCycles": "${level}" } } } }\n`
  const biome = write(join(project, 'biome.json'), config('error'))
  write(join(project, 'tsconfig.json'), '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }\n')
  write(join(project, 'src/order.ts'), "#!/usr/bin/env bun\nimport { customer } from './customer'\n\nexport const order = () => customer\n")
  write(join(project, 'package.json'), '{ "name": "shop" }\n')
  const customer = write(join(project, 'src/customer.ts'), 'export const customer = 1\n')
  const rulesOf = (content: string): readonly string[] => edit('Write', { file_path: customer, content }).findings.map(({ rule, line }) => `${line} ${rule}`)
  const loop = "import { order } from '@/order'\n\nexport const customer = () => order\n"
  expect(rulesOf(loop)).toEqual(['1 biome/suspicious/noImportCycles'])
  expect(rulesOf("import type { order } from '@/order'\n\nexport const customer = (made: typeof order) => made\n")).toEqual([])
  write(biome, config('off'))
  expect(rulesOf(loop)).toEqual([])
})

test("a biome config with an unknown key fails the check with Biome's reason", () => {
  withLinters('biome')
  write(join(project, 'biome.json'), '{ "linter": { "rules": { "nope": 1 } } }\n')
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const total = 2;\n' })
  expect(answer.failures.join()).toContain('Found an unknown key `nope`')
})

test('a typescript with no language server gives its reason after one start', () => {
  withLinters('tsc')
  write(join(project, 'tsconfig.json'), '{}\n')
  write(join(project, 'node_modules', 'typescript', 'bin', 'tsc'), `import { appendFileSync } from 'node:fs'\nappendFileSync('${home}/starts', 'start ')\nconsole.error("error TS5023: Unknown compiler option '--lsp'.")\nprocess.exit(1)\n`)
  const answer = edit('Write', { file_path: join(project, 'src', 'app.ts'), content: 'export const total = 2\n' })
  expect(answer.failures.join()).toContain("error TS5023: Unknown compiler option '--lsp'.")
  expect(readFileSync(join(home, 'starts'), 'utf8')).toBe('start ')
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
  const sharp = write(join(project, 'vendor', 'bin', 'sharp'), `#!/bin/sh\necho "$@" > ${asked}\nif grep -q '"one"'; then echo '${JSON.stringify({ issues: [issue] })}'; exit 1; fi\necho '${JSON.stringify({ issues: [] })}'\n`)
  Bun.spawnSync(['chmod', '+x', sharp])
  const file = join(project, 'app', 'Total.sharp')
  expect(edit('Write', { file_path: file, content: 'class Total {\n  public int total() => 1;\n}\n' })).toEqual({ failures: [], findings: [] })
  expect(readFileSync(asked, 'utf8')).toBe('build --stdin-input app/Total.sharp --reporting-format json\n')
  expect(edit('Write', { file_path: file, content: 'class Total {\n  public int total() => "one";\n}\n' }).refuse).toBe('Edit to app/Total.sharp refused. Fix every error, then edit again.\n\n  2  error  sharp/invalid-return-statement  Invalid return statement.\n     > public int total() => "one";')
})

test("a .sharp write that adds a name nothing uses yet, or breaks another file, lands with warnings, and the commit refuses both", () => {
  withLinters('sharp')
  write(join(project, 'composer.json'), '{ "require": { "heyjordanparker/php-sharp-composer": "0.24.79" } }\n')
  const issue = (file: string, line: number, code: string, message: string) => ({ level: 'Error', code, message, annotations: [{ kind: 'Primary', span: { file_id: { name: file }, start: { line: line - 1 } } }] })
  const old = issue('app/Old.sharp', 2, 'invalid-return-statement', 'Invalid return type.')
  const broken = [issue('app/Cart.sharp', 3, 'non-existent-method', 'Method `Price.total` does not exist.'), issue('app/Price.sharp', 2, 'too-wide-member', '`Price.sum` is public, and nothing outside `Price` uses it.')]
  const sharp = write(join(project, 'vendor', 'bin', 'sharp'), `#!/bin/sh\ncase "$*" in *--stdin-input*) echo '${JSON.stringify({ issues: broken })}';; *) echo '${JSON.stringify({ issues: [old, ...broken] })}';; esac\nexit 1\n`)
  Bun.spawnSync(['chmod', '+x', sharp])
  const file = write(join(project, 'app', 'Price.sharp'), 'public class Price {\n  public int total() => 1;\n}\n')
  const content = 'public class Price {\n  public int sum() => 1;\n}\n'
  expect(edit('Write', { file_path: file, content }).note).toBe('Edit to app/Price.sharp allowed with warnings:\n\n  1  warning  sharp/non-existent-method  This write breaks app/Cart.sharp, line 3: Method `Price.total` does not exist.\n  2  warning  sharp/too-wide-member      `Price.sum` is public, and nothing outside `Price` uses it.\n     > public int sum() => 1;')
  write(file, content)
  for (const name of ['Cart', 'Old']) write(join(project, 'app', `${name}.sharp`), `class ${name} {}\n`)
  const checked = rulebook(['check'])
  expect(checked.code).toBe(1)
  expect(checked.stdout).toContain('2  error  sharp/too-wide-member')
  expect(checked.stdout).toContain('3  error  sharp/non-existent-method')
})

test('a .sharp write PHP# finds no type error in, and a full check, hold what its lint reports after the first report', () => {
  withLinters('sharp')
  write(join(project, 'composer.json'), '{ "require": { "heyjordanparker/php-sharp-composer": "0.24.191" } }\n')
  const lint = { issues: [{ level: 'Error', code: 'no-eval', message: 'Unsafe use of `eval`.', annotations: [{ kind: 'Primary', span: { file_id: { name: 'app/Total.sharp' }, start: { line: 1 } } }] }] }
  const reports = write(join(home, 'sharp-reports'), `${JSON.stringify({ issues: [] }, null, 2)}${JSON.stringify(lint, null, 2)}`)
  const sharp = write(join(project, 'vendor', 'bin', 'sharp'), `#!/bin/sh\ncat ${reports}\nexit 1\n`)
  Bun.spawnSync(['chmod', '+x', sharp])
  const file = join(project, 'app', 'Total.sharp')
  const content = 'class Total {\n  public int total() => eval("1");\n}\n'
  expect(edit('Write', { file_path: file, content }).refuse).toBe('Edit to app/Total.sharp refused. Fix every error, then edit again.\n\n  2  error  sharp/no-eval  Unsafe use of `eval`.\n     > public int total() => eval("1");')
  write(file, content)
  expect(rulebook(['check']).stdout).toContain('2  error  sharp/no-eval')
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
