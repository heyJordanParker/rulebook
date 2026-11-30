import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Call, Severity } from './api.ts'
import { checkFile, globRegExp } from './check.ts'
import { COMMAND, CONFIG_FILE, FINISH, globalConfigFile, isRecord, isSeverity, loadSettings, projectRoot } from './config.ts'
import { checkEdit, EDIT_TOOLS, editedFile, editRoot, realFile } from './edit.ts'
import { listedFiles } from './files.ts'
import { editAnswer, type EditAnswer } from './report.ts'
import { loadRules, severityOf, withSeverities } from './rules.ts'
import { approve, editStep, events, finishText, recorded, recordStep } from './state.ts'

export type Question = 'call' | 'text' | 'record' | 'finish' | 'approve' | 'events' | 'rules'

type Severities = Readonly<Record<string, Severity | 'off'>>

type Text = { readonly name: string; readonly text: string; readonly cwd: string; readonly call?: Call; readonly session?: string }

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish'])

const FAILURE_MARKERS = [/\b[1-9]\d* (?:failed|failing|failures?)\b/i, /^FAIL\b/m, /test result: FAILED/, /^not ok \d+/m, /\b[1-9]\d* (?:tests?|specs?) failed\b/i]

type Answerer = {
  root(input: unknown): string
  answer(input: unknown, root: string): Promise<unknown>
}

const QUESTIONS: Readonly<Record<Question, Answerer>> = {
  call: {
    root: (input) => callRoot(callOf(input)),
    answer: (input, root) => checkToolCall(callOf(input), root, severitiesOf(input)),
  },
  text: {
    root: (input) => {
      const { cwd } = textOf(input)
      return projectRoot(cwd, cwd)
    },
    answer: async (input, root) => {
      const text = textOf(input)
      return recorded(await checkText(text, root, severitiesOf(input)), { session: text.session, subject: text.name, root })
    },
  },
  record: {
    root: (input) => callRoot(callOf(input)),
    answer: async (input, root) => {
      const call = callOf(input)
      const step = await stepOf(call, root, isRecord(input) && input.success === true, isRecord(input) && typeof input.output === 'string' ? input.output : '')
      if (step !== undefined) recordStep(call.session, root, step)
      return {}
    },
  },
  finish: {
    root: (input) => {
      const cwd = cwdOf(input)
      return projectRoot(cwd, cwd)
    },
    answer: async (input, root) => {
      const session = isRecord(input) && typeof input.session_id === 'string' ? input.session_id : undefined
      const text = finishText(session, root)
      if (text === '') return { failures: [], findings: [] }
      const checked = { name: FINISH, text, cwd: cwdOf(input), ...(session === undefined ? {} : { session }) }
      return recorded(await checkText(checked, root, severitiesOf(input)), { session, subject: FINISH, root })
    },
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
    answer: (input, root) => listRules(cwdOf(input), root),
  },
}

export const QUESTIONS_ASKED: readonly Question[] = Object.keys(QUESTIONS) as Question[]

export function isQuestion(name: string): name is Question {
  return Object.hasOwn(QUESTIONS, name)
}

export function projectOf(question: Question, input: unknown): string {
  return QUESTIONS[question].root(input)
}

export function answer(question: Question, input: unknown, root: string): Promise<unknown> {
  return QUESTIONS[question].answer(input, root)
}

async function checkText({ name, text, cwd, call }: Text, root: string, severities: Severities): Promise<EditAnswer> {
  const settings = await loadSettings(cwd, root)
  if (!name.startsWith('@')) throw new Error('The text question checks a message by its @-name, such as @reply or @inbox/<id>.md.')
  const { rules } = await loadRules(settings)
  const report = await checkFile(settings, withSeverities(rules, severities), name, text, { scope: 'edit', imported: async () => new Set(), ...(call === undefined ? {} : { call }) })
  return editAnswer(report)
}

async function checkToolCall(call: Call, root: string, severities: Severities): Promise<EditAnswer | null> {
  if (EDIT_TOOLS.has(call.tool)) return recorded(await checkEdit(call, root, severities), { session: call.session, subject: editSubject(call, root), root })
  const name = await messageOf(call, root)
  if (name === undefined) return null
  const text = { name, text: messageText(name, call.input), cwd: call.cwd, call }
  return recorded(await checkText(text, root, severities), { session: call.session, subject: name === COMMAND ? text.text : name, root })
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

async function listRules(cwd: string, root: string): Promise<unknown> {
  const settings = await loadSettings(cwd, root)
  await loadRules(await loadSettings(root, root))
  const configured = ((await listedFiles(cwd)) ?? []).filter((path) => basename(path) === CONFIG_FILE && path !== CONFIG_FILE).map(dirname)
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
      rules: folder.rules.flatMap(({ id, description, level, metadata, files = folder.settings.files }) => (level === 'off' ? [] : [{
        id,
        description,
        severity: severityOf(level),
        metadata,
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
  if (!isRecord(input) || typeof input.name !== 'string' || typeof input.text !== 'string' || typeof input.cwd !== 'string') throw new Error('The text question reads {"name", "text", "cwd"}, with "session_id" when there is one.')
  const session = typeof input.session_id === 'string' && input.session_id !== '' ? { session: input.session_id } : {}
  return { name: input.name, text: input.text, cwd: input.cwd, ...session }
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

function cwdOf(input: unknown): string {
  if (!isRecord(input) || typeof input.cwd !== 'string') throw new Error('The question reads {"cwd"}.')
  return input.cwd
}
