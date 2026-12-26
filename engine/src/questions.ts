import { closeSync, existsSync, openSync, readSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Call, Severity } from './api.ts'
import { checkFile, displayPath, exampleReports, globRegExp, hasFinishRule, isCovered, isPrompt, isSkipped, lintProject } from './check.ts'
import { weakenings } from './commit.ts'
import { COMMAND, CONFIG_FILE, FINISH, globalConfigFile, isInside, isRecord, isSeverity, isStrings, loadSettings, projectRoot, REPLY, type Settings } from './config.ts'
import { checkEdit, EDIT_TOOLS, editedFile, editRoot, fileRoot, realFile } from './edit.ts'
import { filesBySettings, importedFiles, listedFiles, loadImportedFiles, projectFiles, ruleTestFiles } from './files.ts'
import { profiled, timed, worked } from './profile.ts'
import { checkOutput, type CheckOutput, editAnswer, type EditAnswer } from './report.ts'
import { collectTrees, type LoadedRule, loadRules, severityOf, withSeverities } from './rules.ts'
import { approve, editStep, events, finishText, recorded, recordStep } from './state.ts'

export type Question = 'call' | 'text' | 'record' | 'stop' | 'approve' | 'events' | 'rules' | 'check'

type Severities = Readonly<Record<string, Severity | 'off'>>

type Text = { readonly name: string; readonly text: string; readonly cwd: string; readonly session?: string; readonly call?: Call }

type Stop = { readonly call: Call; readonly reply?: string }

type Checked = { readonly cwd: string; readonly skip: readonly string[]; readonly isJson: boolean; readonly isProfiled: boolean; readonly files?: readonly string[]; readonly stdin?: Stdin; readonly base?: string }

type Stdin = { readonly path: string; readonly text: string }

const FILES_AT_ONCE = 64

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish'])

const FAILURE_MARKERS = [/\b[1-9]\d* (?:failed|failing|failures?)\b/i, /^FAIL\b/m, /test result: FAILED/, /^not ok \d+/m, /\b[1-9]\d* (?:tests?|specs?) failed\b/i]

type Answerer = {
  root(input: unknown): string
  answer(input: unknown, root: string): Promise<unknown>
}

const QUESTIONS: Readonly<Record<Question, Answerer>> = {
  call: {
    root: (input) => callRoot(callOf(input)),
    answer: (input, root) => checkToolCall(callOf(input), root, severitiesOf(input), rolesOf(input)),
  },
  text: {
    root: (input) => {
      const { cwd } = textOf(input)
      return projectRoot(cwd, cwd)
    },
    answer: async (input, root) => {
      const text = textOf(input)
      return recorded(await checkText(text, root, severitiesOf(input), rolesOf(input)), { session: text.session, subject: text.name, root })
    },
  },
  record: {
    root: (input) => callRoot(callOf(input)),
    answer: async (input, root) => {
      const call = callOf(input)
      if (!(await keepsSteps(call.cwd, root))) return {}
      const step = await stepOf(call, root, isRecord(input) && input.success === true, isRecord(input) && typeof input.output === 'string' ? input.output : '')
      if (step !== undefined) recordStep(call.session, root, step)
      return {}
    },
  },
  stop: {
    root: (input) => {
      const cwd = cwdOf(input)
      return projectRoot(cwd, cwd)
    },
    answer: (input, root) => checkStop(stopOf(input), root, severitiesOf(input), rolesOf(input)),
  },
  approve: {
    root: (input) => {
      const cwd = cwdOf(input)
      return projectRoot(cwd, cwd)
    },
    answer: async (input, root) => {
      if (!isRecord(input) || typeof input.subject !== 'string' || input.subject.trim() === '' || !Number.isInteger(input.minutes) || (input.minutes as number) < 1) throw new Error('The approve question reads {"cwd", "subject", "minutes"}.')
      return approve(approvedSubject(input.subject, cwdOf(input), root), input.minutes as number)
    },
  },
  events: {
    root: (input) => {
      const cwd = cwdOf(input)
      return projectRoot(cwd, cwd)
    },
    answer: async (input, root) => events(isRecord(input) && input.all === true ? undefined : root),
  },
  rules: {
    root: (input) => {
      const cwd = cwdOf(input)
      return projectRoot(cwd, cwd)
    },
    answer: async (input, root) => {
      const run = () => listRules(cwdOf(input), root)
      if (!isRecord(input) || input['profile-rules'] !== true) return run()
      const { answer: listing, work } = await worked(run)
      return { ...listing, work }
    },
  },
  check: {
    root: (input) => {
      const { cwd, stdin } = checkedOf(input)
      return stdin === undefined || stdin.path.startsWith('@') ? projectRoot(cwd, cwd) : fileRoot(realFile(stdin.path, cwd), cwd)
    },
    answer: (input, root) => {
      const checked = checkedOf(input)
      const run = () => (checked.stdin === undefined ? checkProject(checked, root) : checkStdin(checked, checked.stdin, root))
      return checked.isProfiled ? profiled(checked.isJson, run) : run()
    },
  },
}

export const QUESTIONS_ASKED: readonly Question[] = Object.keys(QUESTIONS) as Question[]

export function isQuestion(name: string): name is Question {
  return Object.hasOwn(QUESTIONS, name)
}

export function projectOf(question: Question, input: unknown): string {
  return QUESTIONS[question].root(input)
}

export async function answer(question: Question, input: unknown, root: string): Promise<unknown> {
  return QUESTIONS[question].answer(input, root)
}

async function checkText({ name, text, cwd, call }: Text, root: string, severities: Severities, roles: readonly string[]): Promise<EditAnswer> {
  const settings = await loadSettings(cwd, root)
  const { rules } = await loadRules(settings)
  const report = await checkFile(settings, withSeverities(rules, severities), name, text, { scope: 'edit', imported: async () => new Set(), roles, ...(call === undefined ? {} : { call }) })
  return editAnswer(report)
}

async function checkToolCall(call: Call, root: string, severities: Severities, roles: readonly string[]): Promise<EditAnswer | null> {
  if (EDIT_TOOLS.has(call.tool)) return recorded(await checkEdit(call, root, severities, roles), { session: call.session, subject: editSubject(call, root), root })
  const name = await messageOf(call, root)
  if (name === undefined) return null
  const text = { name, text: messageText(name, call.input), cwd: call.cwd, call }
  return recorded(await checkText(text, root, severities, roles), { session: call.session, subject: name === COMMAND ? text.text : name, root })
}

async function checkStop({ call, reply }: Stop, root: string, severities: Severities, roles: readonly string[]): Promise<EditAnswer> {
  const { cwd, session } = call
  const checked = async (name: string, text: string) => recorded(await checkText({ name, text, cwd, call }, root, severities, roles), { session, subject: name, root })
  const replied = reply === undefined ? undefined : await checked(REPLY, reply)
  if (replied?.refuse !== undefined) return replied
  const steps = (await keepsSteps(cwd, root)) ? finishText(session, root) : ''
  const finished = steps === '' ? { failures: [], findings: [] } : await checked(FINISH, steps)
  return replied === undefined ? finished : { ...finished, failures: [...replied.failures, ...finished.failures], findings: [...replied.findings, ...finished.findings] }
}

async function keepsSteps(cwd: string, root: string): Promise<boolean> {
  const { rules } = await loadRules(await loadSettings(isInside(root, cwd) ? cwd : root, root))
  return hasFinishRule(rules)
}

async function checkProject({ cwd, skip, isJson, files, base }: Checked, root: string): Promise<CheckOutput> {
  const settings = await loadSettings(cwd, root)
  const unloaded = new Set<string>()
  const rulesOf = async (own: Settings): Promise<readonly LoadedRule[]> => {
    const loaded = await loadRules(own)
    for (const failure of loaded.failures) unloaded.add(failure)
    return loaded.rules
  }
  const rules = await timed('rulebook: loading rules', () => rulesOf(settings))
  const sources = new Set(rules.flatMap((rule) => (rule.kind === 'static' && rule.examples !== undefined ? [rule.source] : [])))
  const named = files?.map((file) => namedFile(file, cwd))
  const examined = named?.filter((file) => sources.has(file))
  const groups = await timed('rulebook: finding files', async () => (named === undefined
    ? new Map([[settings, []], ...(await filesBySettings(root, projectFiles(settings, await listedFiles(cwd))))])
    : await filesBySettings(root, named.filter((file) => !sources.has(file)))))
  const projectImports = named === undefined ? importedFiles(root, groups) : undefined
  const imported = (): Promise<ReadonlySet<string>> => (projectImports === undefined ? loadImportedFiles(root) : Promise.resolve(projectImports))
  const checked = named?.filter((file) => !sources.has(file)) ?? [...new Set([...(await coveredFiles(groups, rulesOf)), ...(await imported()), ...messageFiles(settings)])]
  const reports = await inTurn(checked, async (file) => {
    if (named === undefined && !isTextFile(file)) return undefined
    const own = displayPath(settings, file).startsWith('@') ? settings : await loadSettings(dirname(file), root)
    const report = await checkFile(own, await rulesOf(own), file, await Bun.file(file).text(), { scope: 'all', imported, skip })
    if (report === undefined && named !== undefined) throw new Error(`${file} is not a Prompt, a rule test, a pattern rule, or a file a rule's files cover.`)
    await timed('rulebook: freeing memory', collectTrees)
    return report
  })
  const examples = examined?.length === 0 ? [] : await timed("rulebook: proving rules' examples", () => exampleReports(settings, rules, examined === undefined ? undefined : new Set(examined)))
  const linted = new Map([...groups].map(([own, owned]) => [{ ...own, linters: own.linters.filter((name) => !isSkipped(skip, name)) }, owned]))
  const weakened = base === undefined ? [] : [await weakenings(root, base)].filter(({ findings }) => findings.length > 0)
  const linterReports = await lintProject(linted, reports.filter((report) => report !== undefined), named === undefined ? undefined : checked)
  return checkOutput([...linterReports, ...examples, ...weakened], [...unloaded], isJson)
}

async function checkStdin({ cwd, skip, isJson }: Checked, { path, text }: Stdin, root: string): Promise<CheckOutput> {
  const file = path.startsWith('@') ? path : realFile(path, cwd)
  const settings = await loadSettings(file.startsWith('@') ? cwd : dirname(file), root)
  const { rules, failures } = await timed('rulebook: loading rules', () => loadRules(settings))
  const report = await checkFile(settings, rules, file, text, { scope: 'edit', imported: () => loadImportedFiles(root), skip })
  const { refuse, note } = editAnswer(report)
  return { output: isJson ? JSON.stringify({ reports: report === undefined ? [] : [report], failures }) : (refuse ?? note ?? ''), exitCode: refuse === undefined ? 0 : 1 }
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

async function inTurn<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<readonly R[]> {
  const results: R[] = []
  let next = 0
  const lane = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++
      results[index] = await run(items[index] as T)
    }
  }
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, lane))
  return results
}

function isTextFile(file: string): boolean {
  if (statSync(file, { throwIfNoEntry: false })?.isFile() !== true) return false
  const opened = openSync(file, 'r')
  try {
    const start = Buffer.alloc(8000)
    return !start.subarray(0, readSync(opened, start)).includes(0)
  } finally {
    closeSync(opened)
  }
}

function namedFile(file: string, cwd: string): string {
  const path = resolve(cwd, file)
  if (!existsSync(path)) throw new Error(`${file} does not exist.`)
  return realpathSync(path)
}

function approvedSubject(subject: string, cwd: string, root: string): string {
  const path = resolve(cwd, subject)
  return subject.includes(' ') || !existsSync(path) ? subject : editStep(root, realFile(path, cwd)).slice('edit '.length)
}

async function messageOf(call: Call, root: string): Promise<string | undefined> {
  const messages = Object.entries((await loadSettings(call.cwd, root)).messages)
  const name = messages.find(([, { tools }]) => tools.some((glob) => globRegExp(glob).test(call.tool)))?.[0]
  return name === undefined ? undefined : `@${name}`
}

function callRoot(call: Call): string {
  return EDIT_TOOLS.has(call.tool) ? editRoot(call) : projectRoot(call.cwd, call.cwd)
}

function editSubject(call: Call, root: string): string {
  const file = editedFile(call)
  return file === undefined ? call.tool : editStep(root, file).slice('edit '.length)
}

async function stepOf(call: Call, root: string, success: boolean, output: string): Promise<string | undefined> {
  if (EDIT_TOOLS.has(call.tool)) {
    const file = editedFile(call)
    return file === undefined ? undefined : editStep(root, file)
  }
  if ((await messageOf(call, root)) !== COMMAND) return undefined
  const command = commandText(call.input.command ?? call.input.cmd).trim()
  if (command === '') return undefined
  const masked = /[|;]/.test(command)
  const passed = success && !(masked && FAILURE_MARKERS.some((marker) => marker.test(output)))
  return `${passed ? 'run' : 'fail'} ${command.replaceAll('\n', ' ')}`
}

function severitiesOf(input: unknown): Severities {
  const rules = isRecord(input) ? input.rules : undefined
  if (rules === undefined) return {}
  if (!isRecord(rules) || !Object.values(rules).every((severity) => severity === 'off' || isSeverity(severity))) throw new Error('"rules" maps each rule name to "error", "warn", "ask", "shadow", or "off", as a config\'s rules do.')
  return rules as Severities
}

function rolesOf(input: unknown): readonly string[] {
  const roles = isRecord(input) ? input.roles : undefined
  if (roles === undefined) return []
  if (!isStrings(roles)) throw new Error('"roles" lists the names of the roles the session holds, such as ["builder"].')
  return roles
}

async function listRules(cwd: string, root: string): Promise<Readonly<Record<string, unknown>>> {
  const settings = await loadSettings(cwd, root)
  await loadRules(await loadSettings(root, root))
  const configured = ((await listedFiles(root)) ?? []).filter((path) => basename(path) === CONFIG_FILE && path !== CONFIG_FILE).map(dirname)
  const folders = await Promise.all(['', ...configured].map(async (path) => {
    const own = await loadSettings(join(root, path), root)
    return { path, settings: own, ...(await loadRules(own)) }
  }))
  const regExpsOf = (globs: readonly string[]) => globs.map(globRegExp).map(({ source, flags }) => ({ source, flags }))
  return {
    root,
    sources: [...new Set([globalConfigFile(), join(root, CONFIG_FILE), ...folders.flatMap((folder) => folder.settings.configs.flatMap((config) => [config.file, ...Object.values(config.plugins)]))])],
    folders: folders.map((folder) => ({
      path: folder.path,
      rules: folder.rules.flatMap(({ id, description, level, metadata, roles, files = folder.settings.files }) => (level === 'off' ? [] : [{
        id,
        description,
        severity: severityOf(level),
        metadata,
        ...(roles === undefined ? {} : { roles }),
        isEverywhere: files.some((glob) => glob === (folder.path === '' ? '**' : `${folder.path}/**`) || glob.startsWith('@')),
        files: regExpsOf(files),
      }])),
    })),
    messages: Object.entries(settings.messages).map(([name, { tools }]) => ({ name: `@${name}`, tools: regExpsOf(tools) })),
    failures: [...new Set(folders.flatMap((folder) => folder.failures))],
  }
}

function callOf(input: unknown): Call {
  if (!isRecord(input) || typeof input.tool_name !== 'string' || !isRecord(input.tool_input) || typeof input.cwd !== 'string') throw new Error('A tool call is {"tool_name", "tool_input", "cwd"}, with "session_id", "agent_type", "agent_id", and "transcript_path" when Claude Code sends them.')
  return { tool: input.tool_name, input: input.tool_input, cwd: input.cwd, ...whoCalls(input) }
}

function whoCalls(input: Readonly<Record<string, unknown>>): Omit<Call, 'tool' | 'input' | 'cwd'> {
  const fields = { session: input.session_id, agentType: input.agent_type, agentId: input.agent_id, transcriptPath: input.transcript_path }
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => typeof value === 'string' && value !== ''))
}

function textOf(input: unknown): Text {
  if (!isRecord(input) || typeof input.cwd !== 'string' || typeof input.name !== 'string' || !input.name.startsWith('@') || typeof input.text !== 'string') throw new Error('The text question reads {"cwd", "name", "text"}, with "session_id": the text a message holds and its @-name, such as @fetch.')
  return { cwd: input.cwd, name: input.name, text: input.text, ...(typeof input.session_id === 'string' && input.session_id !== '' ? { session: input.session_id } : {}) }
}

function stopOf(input: unknown): Stop {
  if (!isRecord(input) || typeof input.cwd !== 'string' || (input.reply !== undefined && typeof input.reply !== 'string')) throw new Error('The stop question reads {"cwd"}, with "session_id", "agent_type", "agent_id", "transcript_path", and the "reply" the agent ended its turn with when there is one.')
  const reply = typeof input.reply === 'string' && input.reply.trim() !== '' ? { reply: input.reply } : {}
  return { call: { tool: 'Stop', input: {}, cwd: input.cwd, ...whoCalls(input) }, ...reply }
}

function messageText(name: string, input: Readonly<Record<string, unknown>>): string {
  return name === COMMAND ? commandText(input.command ?? input.cmd) : textsOf(input).join('\n\n')
}

function commandText(command: unknown): string {
  if (typeof command === 'string') return command
  if (!Array.isArray(command) || !command.every((word) => typeof word === 'string')) return ''
  const [shell = '', flag = '', script] = command
  return command.length === 3 && SHELLS.has(basename(shell)) && /^-[a-z]*c$/.test(flag) && script !== undefined ? script : command.join(' ')
}

function textsOf(value: unknown): readonly string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(textsOf)
  if (isRecord(value)) return Object.values(value).flatMap(textsOf)
  return []
}

function checkedOf(input: unknown): Checked {
  const usage = 'The check question reads {"cwd"}, with "files", "stdin" as {"path", "text"}, or the "ci" base, one at a time, the "skip" names, the "reporter", default or json, and "profile-rules", true or false.'
  if (!isRecord(input) || typeof input.cwd !== 'string') throw new Error(usage)
  const { files, stdin, ci, skip = [], reporter = 'default', 'profile-rules': isProfiled = false } = input
  const target = {
    ...(isStrings(files) && files.length > 0 ? { files } : {}),
    ...(isRecord(stdin) && typeof stdin.path === 'string' && typeof stdin.text === 'string' ? { stdin: { path: stdin.path, text: stdin.text } } : {}),
    ...(typeof ci === 'string' ? { base: ci } : {}),
  }
  const given = [files, stdin, ci].filter((value) => value !== undefined).length
  if (given > 1 || Object.keys(target).length !== given || !isStrings(skip) || (reporter !== 'default' && reporter !== 'json') || typeof isProfiled !== 'boolean') throw new Error(usage)
  return { cwd: input.cwd, skip, isJson: reporter === 'json', isProfiled, ...target }
}

function cwdOf(input: unknown): string {
  if (!isRecord(input) || typeof input.cwd !== 'string') throw new Error('The question reads {"cwd"}.')
  return input.cwd
}
