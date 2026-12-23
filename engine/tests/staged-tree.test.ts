import { expect, setDefaultTimeout, test } from 'bun:test'
import { symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { git, project, rulebook, useProject, write } from './project.ts'

setDefaultTimeout(60_000)
useProject()

test("rulebook check --staged refuses a type error the commit causes in a caller it never staged, with the project's own TypeScript", async () => {
  write(join(project, '.gitignore'), 'node_modules\n')
  symlinkSync(join(import.meta.dir, '..', 'node_modules'), join(project, 'node_modules'))
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['tsc'] }\n")
  write(join(project, 'tsconfig.json'), '{ "compilerOptions": { "strict": true }, "include": ["src"] }\n')
  write(join(project, 'src', 'price.ts'), 'export function price(): number {\n  return 1\n}\n')
  write(join(project, 'src', 'checkout.ts'), "import { price } from './price'\n\nexport const total: number = price()\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  write(join(project, 'src', 'price.ts'), "export function price(): string {\n  return '1'\n}\n")
  git('add', 'src/price.ts')
  expect(rulebook(['check', '--staged'])).toEqual({
    code: 1,
    stdout: [
      'Commit refused. Fix every error, stage the fix, then commit again.',
      "src/checkout.ts\n  3  error  tsc/TS2322  Type 'string' is not assignable to type 'number'.\n     > export const total: number = price()",
      '1 error, 0 warnings in 2 files',
    ].join('\n\n') + '\n',
    stderr: '',
  })
})

function importingProject(): void {
  write(join(project, 'rulebook.config.ts'), "export default { linters: ['oxlint'] }\n")
  write(join(project, '.oxlintrc.json'), '{ "plugins": ["import"], "rules": { "import/named": "error" } }\n')
  write(join(project, 'src', 'lib.js'), 'export const total = 1\nexport const count = 2\n')
  write(join(project, 'src', 'app.js'), "import { count, total } from './lib.js'\n\nexport const sum = count + total\n")
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
}

const TOTAL_REFUSED = {
  code: 1,
  stdout: [
    'Commit refused. Fix every error, stage the fix, then commit again.',
    'src/app.js\n  1  error  oxlint/import/named  named import "total" not found help: Does "./lib.js" have the export "total"?\n     > import { count, total } from \'./lib.js\'',
    '1 error, 0 warnings in 2 files',
  ].join('\n\n') + '\n',
  stderr: '',
}

test('rulebook check --staged refuses an error the commit adds to a file it never staged, and not one HEAD already had', async () => {
  importingProject()
  write(join(project, 'src', 'app.js'), "import { count, total } from './lib.js'\nimport { missing } from './lib.js'\n\nexport const sum = count + total + missing\n")
  git('add', 'src/app.js')
  git('commit', '-q', '-m', 'an error HEAD keeps')
  write(join(project, 'src', 'lib.js'), 'export const count = 2\n')
  git('add', 'src/lib.js')
  expect(rulebook(['check', '--staged'])).toEqual(TOTAL_REFUSED)
  write(join(project, 'src', 'lib.js'), 'export const total = 1\nexport const count = 3\n')
  git('add', 'src/lib.js')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
})

test("rulebook check --staged lints the commit's tree, never the working tree", async () => {
  importingProject()
  write(join(project, 'src', 'lib.js'), 'export const total = 1\nexport const count = 3\n')
  git('add', 'src/lib.js')
  write(join(project, 'src', 'lib.js'), 'export const count = 3\n')
  expect(rulebook(['check', '--staged'])).toEqual({ code: 0, stdout: '0 errors, 0 warnings in 1 file\n', stderr: '' })
  git('add', 'src/lib.js')
  write(join(project, 'src', 'app.js'), "import { count } from './lib.js'\n\nexport const sum = count\n")
  expect(rulebook(['check', '--staged'])).toEqual(TOTAL_REFUSED)
})
