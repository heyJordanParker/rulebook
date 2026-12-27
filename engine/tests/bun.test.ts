import { expect, test } from 'bun:test'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { ask, descendants, home, project, server, useServer, write, written } from './served-project.ts'
import { edit, project as linted, rulebook, useLinterProject, write as writeLinted } from './linter-project.ts'

useServer()
useLinterProject()

const CONFIG = "export default { linters: ['bun'] }\n"
const BUNFIG = '[fmt]\nsemi = false\nsingleQuote = true\n\n[lint.rules]\n"bun/format" = "error"\n"import/no-cycle" = "error"\n'
const TSCONFIG = `{
  "compilerOptions": {
    "strict": true,
    "module": "preserve",
    "moduleResolution": "bundler",
    "noUnusedLocals": true,
    "types": []
  },
  "include": ["src"]
}
`

function setUp(folder: string): string {
  write(join(folder, 'rulebook.config.ts'), CONFIG)
  write(join(folder, 'bunfig.toml'), BUNFIG)
  write(join(folder, 'tsconfig.json'), TSCONFIG)
  write(join(folder, 'package.json'), '{ "name": "shop", "type": "module" }\n')
  return folder
}

type Answer = { readonly refuse?: string; readonly failures: readonly string[]; readonly findings: readonly { readonly rule: string; readonly line: number; readonly message: string }[] }

const answerTo = async (folder: string, path: string, content: string): Promise<Answer> => (await ask('call', written(join(folder, path), content, folder))).answer as Answer
const rulesOf = async (folder: string, path: string, content: string): Promise<readonly string[]> => {
  const { failures, findings } = await answerTo(folder, path, content)
  expect(failures).toEqual([])
  return findings.map(({ rule, line }) => `${line} ${rule}`)
}

test('a TypeScript write in each of three projects leaves one rulebook process and gets its wrong type and unused import back once', async () => {
  const folders = [project, join(home, 'second'), join(home, 'third')].map(setUp)
  for (const folder of folders) {
    write(join(folder, 'src/price.ts'), 'export const price = 2\n')
    expect(await rulesOf(folder, 'src/app.ts', "import { price } from './price'\n\nexport const total: number = 'two'\n")).toEqual(['1 bun/@typescript-eslint/no-unused-vars', '3 bun/TS2322'])
  }
  expect(descendants(server.pid)).toEqual([])
})

test("a write's types are checked against the files on disk as they are now, and a file that imports the written one reads the pending text", async () => {
  setUp(project)
  const price = write(join(project, 'src/price.ts'), 'export const price = 2\n')
  const app = "import { price } from './price'\n\nexport const total: number = price\n"
  expect(await rulesOf(project, 'src/app.ts', app)).toEqual([])
  for (const [text, found] of [["'two'", ['3 bun/TS2322']], ['3', []], ["'three'", ['3 bun/TS2322']]] as const) {
    write(price, `export const price = ${text}\n`)
    expect(await rulesOf(project, 'src/app.ts', app)).toEqual([...found])
  }
  write(join(project, 'src/parts/order.ts'), "import type { Cart } from '../cart'\n\nexport class Order {\n  constructor(public cart: Cart) {}\n}\n")
  write(join(project, 'src/cart.ts'), 'export class Cart {}\n')
  expect(await rulesOf(project, 'src/cart.ts', "import { Order } from './parts/order'\n\nexport class Cart {\n  private items = 1\n  count(): number {\n    return this.items\n  }\n  order(): Order {\n    return new Order(this)\n  }\n}\n")).toEqual([])
})

test('a write reads files added and deleted since the last one, wherever the last one was, and changes nothing in the project', async () => {
  setUp(project)
  write(join(project, 'src/a/one.ts'), 'export const one = 1\n')
  expect(await rulesOf(project, 'src/a/new.ts', "import { one } from './one'\n\nexport const two: number = one\n")).toEqual([])
  write(join(project, 'src/a/three.ts'), 'export const three = 3\n')
  expect(await rulesOf(project, 'src/b/new.ts', "import { three } from '../a/three'\n\nexport const four: number = three\n")).toEqual([])
  rmSync(join(project, 'src/a/one.ts'))
  expect(await rulesOf(project, 'src/a/new.ts', "import { one } from './one'\n\nexport const two: number = one\n")).toEqual(['1 bun/TS2307'])
  expect([...new Bun.Glob('src/**').scanSync(project)]).toEqual(['src/a/three.ts'])
})

// A project that rulebook has checked whole twice, so the next write is checked alone where that is enough.
async function setUpKnown(files: Readonly<Record<string, string>>): Promise<{ savedAt(): number }> {
  setUp(project)
  for (const [path, text] of Object.entries(files)) write(join(project, path), text)
  for (const count of [1, 2]) await rulesOf(project, 'src/first.ts', `export const first = ${count}\n`)
  write(join(project, 'src/first.ts'), 'export const first = 2\n')
  return { savedAt: () => statSync(join(home, 'state/types', project, 'tsconfig.bun-check.tsbuildinfo')).mtimeMs }
}

const EDITOR = {
  'node_modules/editor/package.json': '{ "name": "editor", "version": "1.0.0", "types": "index.d.ts" }\n',
  'node_modules/editor/index.d.ts': 'export interface Commands {\n  bold(): void\n}\nexport declare const commands: Commands\n',
  'node_modules/editor-align/package.json': '{ "name": "editor-align", "version": "1.0.0", "types": "index.d.ts" }\n',
  'node_modules/editor-align/index.d.ts': "import 'editor'\ndeclare module 'editor' {\n  interface Commands {\n    align(side: string): void\n  }\n}\nexport declare const align: number\n",
}
const SAVED = ['known.json', 'read.json', 'tsconfig.bun-check.tsbuildinfo']
const ALIGNED = "import { commands } from 'editor'\n\ncommands.align('left')\n"

test('a write in a project rulebook knows is checked alone, and still knows the types only other files bring in', async () => {
  const { savedAt } = await setUpKnown({ ...EDITOR, 'src/setup.ts': "import { align } from 'editor-align'\n\nexport const setup = align\n", 'src/shop.ts': 'declare global {\n  interface Window {\n    shop: string\n  }\n}\n\nexport const shop = 1\n', 'src/bar.ts': 'export {}\n' })
  const before = savedAt()
  expect(await rulesOf(project, 'src/bar.ts', `${ALIGNED}export const name = (page: Window): string => page.shop\n`)).toEqual([])
  expect(await rulesOf(project, 'src/bar.ts', `${ALIGNED}export const name = (page: Window): number => page.shop\n`)).toEqual(['4 bun/TS2322'])
  expect(savedAt()).toBe(before)
})

test('types that came after the last check of the whole project are known before a write is refused for them', async () => {
  await setUpKnown({ ...EDITOR, 'src/bar.ts': 'export {}\n', 'src/setup.ts': 'export {}\n' })
  expect(await rulesOf(project, 'src/bar.ts', ALIGNED)).toEqual(['3 bun/TS2339'])
  const setup = "import { align } from 'editor-align'\n\nexport const setup = align\n"
  expect(await rulesOf(project, 'src/setup.ts', setup)).toEqual([])
  write(join(project, 'src/setup.ts'), setup)
  expect(await rulesOf(project, 'src/bar.ts', ALIGNED)).toEqual([])
  const pulled = 'export const total = currency\n'
  expect(await rulesOf(project, 'src/bar.ts', pulled)).toEqual(['1 bun/TS2304'])
  write(join(project, 'src/pulled.d.ts'), 'declare const currency: string\n')
  Bun.spawnSync(['git', '-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-q', '--allow-empty', '-m', 'pulled'], { cwd: project })
  expect(await rulesOf(project, 'src/bar.ts', pulled)).toEqual([])
  const own = 'declare const price: number\n'
  expect(await rulesOf(project, 'src/own.d.ts', own)).toEqual([])
  write(join(project, 'src/own.d.ts'), own)
  expect(await rulesOf(project, 'src/bar.ts', 'export const total = price\n')).toEqual([])
})

test('a new file is refused for its wrong type inside the project, and a file outside it is left alone, also beside one the project imports', async () => {
  await setUpKnown({})
  expect(await rulesOf(project, 'src/new.ts', "export const total: number = 'two'\n")).toEqual(['1 bun/TS2322'])
  expect(await rulesOf(project, 'other/new.ts', "export const total: number = 'two'\n")).toEqual([])
  write(join(project, 'scripts/start.ts'), 'export const start = 1\n')
  write(join(project, 'src/uses.ts'), "import { start } from '../scripts/start'\n\nexport const uses = start\n")
  write(join(project, 'scripts/stop.ts'), 'export const stop = 1\n')
  rmSync(join(home, 'state/types'), { recursive: true })
  for (const count of [1, 2]) await rulesOf(project, 'src/first.ts', `export const first = ${count}\n`)
  expect(await rulesOf(project, 'scripts/stop.ts', "export const stop: number = 'two'\n")).toEqual([])
})

test('a write in a package is checked with its own tsconfig.json and the one it extends above it', async () => {
  setUp(project)
  write(join(project, 'packages/shop/tsconfig.json'), '{ "extends": "../../tsconfig.json", "include": ["src"] }\n')
  expect(await rulesOf(project, 'packages/shop/src/new/app.ts', 'export const total = (value) => value\n')).toEqual(['1 bun/TS7006'])
})

test('a write that closes an import loop is refused, and one that loops only through a type is not', async () => {
  setUp(project)
  write(join(project, 'src/order.ts'), "import { customer } from './customer'\n\nexport const order = () => customer\n")
  write(join(project, 'src/customer.ts'), 'export const customer = 1\n')
  expect(await rulesOf(project, 'src/customer.ts', "import { order } from './order'\n\nexport const customer = (): unknown => order\n")).toEqual(['1 bun/import/no-cycle'])
  expect(await rulesOf(project, 'src/customer.ts', "import type { order } from './order'\n\nexport const customer = (made: typeof order): unknown => made\n")).toEqual([])
})

test('a comment that allows an import loop is not reported as unused', async () => {
  setUp(project)
  write(join(project, 'bunfig.toml'), '[lint]\nreportUnusedDisableDirectives = "error"\n\n[lint.rules]\n"import/no-cycle" = "error"\n')
  write(join(project, 'src/order.ts'), "import { customer } from './customer'\n\nexport const order = () => customer\n")
  expect(await rulesOf(project, 'src/customer.ts', "// eslint-disable-next-line import/no-cycle\nimport { order } from './order'\n\nexport const customer = (): unknown => order\n")).toEqual([])
})

test('an unformatted write gets one finding that names what to change, and CSS and JSON are checked when bunfig.toml has a [fmt] section', async () => {
  setUp(project)
  const { findings } = await answerTo(project, 'src/app.ts', 'export const a = 1;\nexport const b = 2;\n')
  expect(findings).toMatchObject([{ rule: 'bun/format', line: 1, message: 'Format the file as Bun does. line 1: Delete `;`, line 2: Delete `;`.' }])
  expect(await rulesOf(project, 'src/a.json', '{\n  "a": 1,\n     "b": 2\n}\n')).toEqual(['3 bun/format'])
  expect(await rulesOf(project, 'src/a.json', '{\n  "a" 1\n}\n')).toEqual(['2 bun/syntax'])
  expect(await rulesOf(project, 'src/a.css', 'a {\n  color:red;\n}\n')).toEqual(['2 bun/format'])
  write(join(project, 'bunfig.toml'), '[lint.rules]\n"no-debugger" = "error"\n')
  expect(await rulesOf(project, 'src/a.css', 'a {\n  color:red;\n}\n')).toEqual([])
})

test('a syntax error is reported once, and while another file does not parse, a write still hears of its own errors, also when it imports that file', async () => {
  setUp(project)
  expect(await rulesOf(project, 'src/app.ts', 'export const = 2\n')).toEqual(['1 bun/syntax'])
  write(join(project, 'src/broken.ts'), 'export const price = 2\nexport const = 2\n')
  write(join(project, 'src/shop.ts'), 'declare global {\n  interface Window {\n    shop: string\n  }\n}\n\nexport const shop = 1\n')
  write(join(project, 'src/types.d.ts'), 'declare const currency: string\n')
  expect(await rulesOf(project, 'src/app.ts', "export const total: number = 'two'\n")).toEqual(['1 bun/TS2322'])
  expect(await rulesOf(project, 'src/app.ts', "import { price } from './broken'\n\nexport const total: string = price\n")).toEqual(['3 bun/TS2322'])
  expect(await rulesOf(project, 'src/app.ts', "import { price } from './broken'\n\nexport const total = `${price} ${currency}`\nexport const name = (page: Window): string => page.shop\n")).toEqual([])
  expect(await rulesOf(project, 'outside.ts', "export const total: number = 'two'\n")).toEqual([])
})

test('a syntax error in a file every other file reads its types from is named, because the types of a write are unknown until it is fixed', async () => {
  setUp(project)
  write(join(project, 'src/types.d.ts'), 'declare const currency: string\ndeclare const = 2\n')
  const { failures, findings } = await answerTo(project, 'src/app.ts', 'export const total = currency\n')
  expect(findings).toEqual([])
  expect(failures).toEqual(['bun did not run on src/app.ts: the type check stopped at an error in src/types.d.ts on line 2: TS1134 Variable declaration expected.'])
})

test("a file that bunfig.toml's ignorePatterns name is left alone, an unknown rule gives Bun's reason, and an .oxlintrc.json works as it is", async () => {
  setUp(project)
  write(join(project, 'bunfig.toml'), '[lint]\nignorePatterns = ["*.gen.ts"]\n\n[lint.rules]\n"no-debugger" = "error"\n')
  expect(await rulesOf(project, 'src/app.gen.ts', 'debugger\n')).toEqual([])
  expect(await rulesOf(project, 'src/app.ts', 'debugger\n')).toEqual(['1 bun/no-debugger'])
  expect(await rulesOf(project, 'src/app.ts', "// eslint-disable-next-line no-debugger\nexport const total: number = 'two'\n")).toEqual(['1 bun/report-unused-disable-directives', '2 bun/TS2322'])
  write(join(project, 'bunfig.toml'), '[lint.rules]\n"nope" = "error"\n')
  expect((await answerTo(project, 'src/app.ts', 'export {}\n')).failures.join()).toContain('Unknown rule "nope"')
  rmSync(join(project, 'bunfig.toml'))
  write(join(project, '.oxlintrc.json'), '{ "plugins": ["typescript"], "rules": { "typescript/no-explicit-any": "error" } }\n')
  expect(await rulesOf(project, 'src/app.ts', 'export const total = (value: any): number => value\n')).toEqual(['1 bun/typescript/no-explicit-any'])
})

test("the saved results of a project's types are deleted at the next start of a worker once its folder is gone", async () => {
  const [gone, kept] = [setUp(join(home, 'gone')), setUp(project)]
  for (const folder of [gone, kept]) {
    mkdirSync(join(folder, 'src'))
    expect(await rulesOf(folder, 'src/app.ts', 'export const total = 2\n')).toEqual([])
  }
  const saved = (folder: string): readonly string[] => [...new Bun.Glob('*').scanSync(join(home, 'state/types', folder))].sort()
  expect([gone, kept].map(saved)).toEqual([SAVED, SAVED])
  rmSync(gone, { recursive: true })
  const other = join(home, 'other')
  setUp(other)
  await rulesOf(other, 'src/app.ts', 'export const total = 2\n')
  expect([gone, kept].map(saved)).toEqual([[], SAVED])
})

test('a full check and a commit find what a write breaks in another file, once each', () => {
  setUpLinted()
  writeLinted(join(linted, 'src/price.ts'), 'export const price = 2\n')
  writeLinted(join(linted, 'src/app.ts'), "import { price } from './price'\n\nexport const total: number = price\n")
  writeLinted(join(linted, 'src/a.json'), '{ "a": 1 }\n')
  expect(rulebook(['check']).stdout).toBe('0 errors, 0 warnings in 0 files\n')
  const git = (...args: readonly string[]): void => void Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: linted })
  git('add', '.')
  git('commit', '-qm', 'first')
  expect(edit('Write', { file_path: join(linted, 'src/price.ts'), content: "export const price = 'two'\n" })).toEqual({ failures: [], findings: [] })
  writeLinted(join(linted, 'src/price.ts'), "export const price = 'two'\n")
  writeLinted(join(linted, 'src/a.json'), '{"a": 1}\n')
  const found = "src/app.ts\n  3  error  bun/TS2322  Type 'string' is not assignable to type 'number'.\n     > export const total: number = price"
  expect(rulebook(['check']).stdout).toContain(found)
  expect(rulebook(['check']).stdout).toContain('1  error  bun/format')
  git('add', 'src/price.ts')
  const commit = rulebook(['check', '--staged'])
  expect(commit.stdout).toContain(found)
  expect(commit.stdout).not.toContain('bun/format')
})

test('a commit with a syntax error in one file and a type error in another is refused for both, and one that leaves an old syntax error alone is refused only for its own', () => {
  setUpLinted()
  const git = (...args: readonly string[]): void => void Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: linted })
  writeLinted(join(linted, 'src/old.ts'), "export const old: number = 'old'\n")
  writeLinted(join(linted, 'src/broken.ts'), 'export const = 2\n')
  writeLinted(join(linted, 'src/app.ts'), "export const total: number = 'two'\n")
  git('add', '.')
  const both = rulebook(['check', '--staged'])
  expect(both.code).toBe(1)
  expect(both.stdout).toContain('src/broken.ts\n  1  error  bun/syntax')
  expect(both.stdout).toContain('src/app.ts\n  1  error  bun/TS2322')
  expect(both.stdout).not.toContain('bun/TS1134')
  git('reset', '-q', 'src/app.ts')
  git('commit', '-qm', 'first')
  git('add', '.')
  const own = rulebook(['check', '--staged'])
  expect(own.code).toBe(1)
  expect(own.stdout).toContain('src/app.ts\n  1  error  bun/TS2322')
  expect(own.stdout).not.toContain('src/broken.ts')
  git('rm', '-qf', 'src/app.ts')
  writeLinted(join(linted, 'src/broken.ts'), 'export const fixed = 2\n')
  git('add', '.')
  expect(rulebook(['check', '--staged'])).toMatchObject({ code: 0 })
})

function setUpLinted(): void {
  writeLinted(join(linted, 'rulebook.config.ts'), CONFIG)
  writeLinted(join(linted, 'bunfig.toml'), BUNFIG)
  writeLinted(join(linted, 'tsconfig.json'), TSCONFIG)
}

test('an edit that adds a name before the code that uses it lands, whether a lint rule warns of the name or not, and an edit that uses a missing name is refused', async () => {
  setUp(project)
  write(join(project, 'src/price.ts'), 'export const price = 2\nexport const tax = 1\nexport type Money = number\n')
  const total = '\nexport const total = 3\n'
  for (const level of ['off', 'warn']) {
    write(join(project, 'bunfig.toml'), `[lint.rules]\n"no-unused-vars" = "${level}"\n"@typescript-eslint/no-unused-vars" = "${level}"\n`)
    for (const added of ["import { price } from './price'\n", "import {\n  price,\n  tax,\n} from './price'\n", "import type { Money } from './price'\n", 'const helper = 3\n']) {
      const { refuse, findings } = await answerTo(project, 'src/app.ts', added + total)
      expect(refuse).toBeUndefined()
      expect(findings.length > 0).toBe(level === 'warn')
    }
  }
  expect(await rulesOf(project, 'src/app.ts', "import { price } from './price'\n\nexport const total: number = price\n")).toEqual([])
  expect((await answerTo(project, 'src/app.ts', '\nexport const total: number = price\n')).refuse).toContain('bun/TS2304')
})

test('a commit is refused for a name it leaves unused, also where a lint rule only warns of that name', () => {
  setUpLinted()
  const git = (...args: readonly string[]): void => void Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: linted })
  writeLinted(join(linted, 'src/price.ts'), 'export const price = 2\n')
  git('add', '.')
  git('commit', '-qm', 'first')
  writeLinted(join(linted, 'src/app.ts'), "import { price } from './price'\n\nexport const total = 3\n")
  git('add', '.')
  const { code, stdout } = rulebook(['check', '--staged'])
  expect(code).toBe(1)
  expect(stdout).toContain("src/app.ts\n  1  error  bun/TS6133  'price' is declared but its value is never read.")
  expect(stdout).not.toContain('no-unused-vars')
})
