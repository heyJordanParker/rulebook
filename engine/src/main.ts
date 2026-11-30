#!/usr/bin/env bun
import { existsSync, realpathSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import packageJson from '../package.json' with { type: 'json' }
import { checkFile, displayPath, exampleReports, isCovered, isPrompt, isSkipped, lintProject } from './check.ts'
import { checkStaged, weakenings } from './commit.ts'
import { loadSettings, projectRoot, type Settings } from './config.ts'
import { fileRoot, realFile } from './edit.ts'
import { filesBySettings, importedFiles, listedFiles, loadImportedFiles, projectFiles, ruleTestFiles } from './files.ts'
import { answer, projectOf } from './questions.ts'
import { commitReport, editAnswer, textReport } from './report.ts'
import { loadRules, type LoadedRule } from './rules.ts'
import { serve } from './serve.ts'

const HELP = `rulebook ${packageJson.version}: checks any file, agent reply, and tool call against your rules and your project's linters.

Usage:
  rulebook check [files...]                Check every file a rule covers, every Prompt, and every rule test of this project, or only the files named, with every rule and linter.
  rulebook check --staged                  Check what the next commit records, on the lines it writes, with every rule and linter. Run it from a git pre-commit hook.
  rulebook check --ci=<base>               Check like rulebook check, and fail when a rule is weaker than at <base> without a reason: deleted, turned down or off, made manual, covering less, or no longer flagging an invalid example.
  rulebook check --stdin-file-path=<path>  Check stdin as the text of the file or message at <path>, such as @reply or @command, with the rules that run always, as an agent's write is checked.
  rulebook check --reporter=json           Print the results as JSON.
  rulebook check --skip=<name>             Skip a rule, every rule of a plugin or folder, a linter, or every agentic rule, such as --skip=agentic. Repeat it to skip more.
  rulebook inspect rules                   Print, for each folder that holds a rulebook.config.ts, each rule that is on there, with its description and the files it covers, and each message with the tools that send it, as JSON.
  rulebook --version                       Print the version.

An agent's write runs only the rules that run always. Every rulebook check runs the manual rules too, whatever starts it: a person, a git hook, or CI.

A file's rules and settings come from ~/.config/rulebook/rulebook.config.ts and the nearest rulebook.config.ts in the file's folder or a folder above it, with every config they extend.`

const REPORTERS = ['default', 'json']

async function main(argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      staged: { type: 'boolean' },
      ci: { type: 'string' },
      'stdin-file-path': { type: 'string' },
      reporter: { type: 'string', default: 'default' },
      skip: { type: 'string', multiple: true, default: [] },
      socket: { type: 'string' },
      'idle-exit': { type: 'string' },
      version: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  const [command, ...named] = positionals
  if (values.version) return print(packageJson.version)
  if (values.help || command === undefined) return print(HELP)
  if (command === '__run_server') return serve({ ...(values.socket === undefined ? {} : { socket: values.socket }), ...(values['idle-exit'] === undefined ? {} : { idleExitMs: Number(values['idle-exit']) }) })
  if (command === 'inspect') return inspect(named)
  if (command !== 'check') throw new Error(`${command} is not a rulebook command. \`rulebook --help\` lists them.`)
  if (!REPORTERS.includes(values.reporter)) throw new Error(`--reporter is default or json, not ${values.reporter}.`)
  const isJson = values.reporter === 'json'
  const stdinPath = values['stdin-file-path']
  if ([values.staged === true, stdinPath !== undefined, named.length > 0, values.ci !== undefined].filter(Boolean).length > 1) throw new Error('rulebook check takes files, --staged, --stdin-file-path, or --ci, one at a time.')
  if (values.staged === true) return staged(values.skip, isJson)
  if (stdinPath !== undefined) return checkStdin(stdinPath, values.skip, isJson)
  return check(named, values.skip, isJson, values.ci)
}

async function inspect([target, ...rest]: readonly string[]): Promise<number> {
  if (target !== 'rules' || rest.length > 0) throw new Error('rulebook inspect takes rules.')
  const input = { cwd: process.cwd() }
  return print(JSON.stringify(await answer('rules', input, projectOf('rules', input))))
}

async function staged(skip: readonly string[], isJson: boolean): Promise<number> {
  const { reports, failures } = await checkStaged(projectRoot(process.cwd(), process.cwd()), skip)
  const { text, isRefused } = commitReport(reports, failures)
  await print(isJson ? JSON.stringify({ reports, failures }) : text)
  return isRefused ? 1 : 0
}

async function checkStdin(path: string, skip: readonly string[], isJson: boolean): Promise<number> {
  const cwd = process.cwd()
  const isMessage = path.startsWith('@')
  const file = isMessage ? path : realFile(path, cwd)
  const root = isMessage ? projectRoot(cwd, cwd) : fileRoot(file, cwd)
  const settings = await loadSettings(isMessage ? cwd : dirname(file), root)
  const { rules, failures } = await loadRules(settings)
  const report = await checkFile(settings, rules, file, await Bun.stdin.text(), { scope: 'edit', imported: () => loadImportedFiles(root), skip })
  const { refuse, note } = editAnswer(report)
  const text = refuse ?? note
  if (isJson) await print(JSON.stringify({ reports: report === undefined ? [] : [report], failures }))
  else if (text !== undefined) await print(text)
  return refuse === undefined ? 0 : 1
}

async function check(named: readonly string[], skip: readonly string[], isJson: boolean, base?: string): Promise<number> {
  const listing = listedFiles(process.cwd())
  const root = projectRoot(process.cwd(), process.cwd())
  const settings = await loadSettings(process.cwd(), root)
  const groups = new Map<Settings, readonly string[]>([[settings, []], ...(await filesBySettings(root, projectFiles(settings, await listing)))])
  const imported = importedFiles(root, groups)
  const unloaded = new Set<string>()
  const rulesOf = async (own: Settings): Promise<readonly LoadedRule[]> => {
    const { rules, failures } = await loadRules(own)
    for (const failure of failures) unloaded.add(failure)
    return rules
  }
  const rules = await rulesOf(settings)
  const sources = new Set(rules.flatMap((rule) => (rule.kind === 'static' && rule.examples !== undefined ? [rule.source] : [])))
  const chosen = named.map((file) => namedFile(file))
  const examined = chosen.filter((file) => sources.has(file))
  const files = named.length > 0 ? chosen.filter((file) => !sources.has(file)) : await textFiles([...new Set([...(await coveredFiles(groups, rulesOf)), ...imported, ...messageFiles(settings)])])
  const checked = await Promise.all(files.map(async (file) => {
    const own = displayPath(settings, file).startsWith('@') ? settings : await loadSettings(dirname(file), root)
    const report = await checkFile(own, await rulesOf(own), file, await Bun.file(file).text(), { scope: 'all', imported: async () => imported, skip })
    if (report === undefined && named.length > 0) throw new Error(`${file} is not a Prompt, a rule test, a pattern rule, or a file a rule's files cover.`)
    return report
  }))
  const examples = named.length > 0 && examined.length === 0 ? [] : await exampleReports(settings, rules, named.length > 0 ? new Set(examined) : undefined)
  const linted = new Map([...groups].map(([own, owned]) => [{ ...own, linters: own.linters.filter((name) => !isSkipped(skip, name)) }, owned]))
  const weakened = base === undefined ? [] : [await weakenings(root, base)].filter(({ findings }) => findings.length > 0)
  const reports = [...(await lintProject(linted, checked.filter((report) => report !== undefined), named.length > 0 ? files : undefined)), ...examples, ...weakened]
  const failures = [...unloaded]
  await print(isJson ? JSON.stringify({ reports, failures }) : textReport(reports, failures))
  return failures.length > 0 || reports.some((report) => report.failures.length > 0 || report.findings.some(({ level }) => level === 'error')) ? 1 : 0
}

async function coveredFiles(groups: ReadonlyMap<Settings, readonly string[]>, rulesOf: (settings: Settings) => Promise<readonly LoadedRule[]>): Promise<readonly string[]> {
  const covered = await Promise.all([...groups].map(async ([settings, files]) => {
    const rules = await rulesOf(settings)
    return [...files.filter((file) => isPrompt(settings, file) || isCovered(settings, rules, file)), ...ruleTestFiles(settings)]
  }))
  return covered.flat()
}

function messageFiles(settings: Settings): readonly string[] {
  return Object.values(settings.messages).flatMap(({ folder }) => (folder === undefined || !existsSync(folder) ? [] : [...new Bun.Glob('**').scanSync({ cwd: folder, absolute: true, dot: true })]))
}

async function textFiles(files: readonly string[]): Promise<readonly string[]> {
  const texts = await Promise.all(files.map(async (file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true && !(await Bun.file(file).slice(0, 8000).bytes()).includes(0)))
  return files.filter((_, index) => texts[index])
}

function namedFile(file: string): string {
  const path = resolve(file)
  if (!existsSync(path)) throw new Error(`${file} does not exist.`)
  return realpathSync(path)
}

async function print(text: string): Promise<number> {
  await Bun.write(Bun.stdout, `${text}\n`)
  return 0
}

main(Bun.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`rulebook: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(2)
  },
)
