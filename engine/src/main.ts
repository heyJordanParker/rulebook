#!/usr/bin/env bun
import { parseArgs } from 'node:util'
import packageJson from '../package.json' with { type: 'json' }
import { checkStaged } from './commit.ts'
import { projectRoot } from './config.ts'
import { answer, projectOf } from './questions.ts'
import { profiled } from './profile.ts'
import { type CheckOutput, commitReport } from './report.ts'
import { serve } from './serve.ts'

const HELP = `rulebook ${packageJson.version}: checks any file, agent reply, and tool call against your rules and your project's linters.

Usage:
  rulebook check [files...]                Check every file a rule covers, every Prompt, and every rule test of this project, or only the files named, with every rule and linter.
  rulebook check --staged                  Check what the next commit records, on the lines it writes, with every rule and linter. Run it from a git pre-commit hook.
  rulebook check --ci=<base>               Check like rulebook check, and fail when a rule is weaker than at <base> without a reason: deleted, turned down or off, made manual, covering less, or no longer flagging an invalid example.
  rulebook check --stdin-file-path=<path>  Check stdin as the text of the file or message at <path>, such as @reply or @command, with the rules that run always, as an agent's write is checked.
  rulebook check --reporter=json           Print the results as JSON.
  rulebook check --profile-rules           Add a table with the time each rule, linter, and step of the check took, the slowest first.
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
      'profile-rules': { type: 'boolean', default: false },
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
  if (values.staged === true) return staged(values.skip, isJson, values['profile-rules'])
  const input = {
    cwd: process.cwd(),
    skip: values.skip,
    reporter: values.reporter,
    'profile-rules': values['profile-rules'],
    ...(named.length > 0 ? { files: named } : {}),
    ...(stdinPath === undefined ? {} : { stdin: { path: stdinPath, text: await Bun.stdin.text() } }),
    ...(values.ci === undefined ? {} : { ci: values.ci }),
  }
  const { output, exitCode } = (await answer('check', input, projectOf('check', input))) as CheckOutput
  if (output !== '') await print(output)
  return exitCode
}

async function inspect([target, ...rest]: readonly string[]): Promise<number> {
  if (target !== 'rules' || rest.length > 0) throw new Error('rulebook inspect takes rules.')
  const input = { cwd: process.cwd() }
  return print(JSON.stringify(await answer('rules', input, projectOf('rules', input))))
}

async function staged(skip: readonly string[], isJson: boolean, isProfiled: boolean): Promise<number> {
  const run = async (): Promise<CheckOutput> => {
    const { reports, failures } = await checkStaged(projectRoot(process.cwd(), process.cwd()), skip)
    const { text, isRefused } = commitReport(reports, failures)
    return { output: isJson ? JSON.stringify({ reports, failures }) : text, exitCode: isRefused ? 1 : 0 }
  }
  const { output, exitCode } = await (isProfiled ? profiled(isJson, run) : run())
  await print(output)
  return exitCode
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
