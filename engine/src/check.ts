import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { relative, resolve } from 'node:path'
import { diffArrays } from 'diff'
import picomatch from 'picomatch/posix'
import { parseShell, type ParsedShell } from '@cmodjs/core/shell.js'
import type { Call } from './api.ts'
import { runAgentic } from './agent.ts'
import { isClaudeMd, isMarkdown, readClaudeMd } from './claude-md.ts'
import { COMMAND, FINISH, isInside, type Settings } from './config.ts'
import { isJev, runJev } from './jev.ts'
import { coveringLinters, lintFolder, lintText, projectLinters, type Covering, type ProjectLinter } from './linters.ts'
import { seconds } from './program.ts'
import { syntaxProblem } from './modules.ts'
import { loadedInTurn, timed, timedModel } from './profile.ts'
import { levelOf, type AgenticRule, type CheckedFile, type Finding, type Level, type LoadedRule, type StaticRule } from './rules.ts'
import { withSlot } from './slots.ts'

type Scope = 'edit' | 'commit' | 'all'

export type Reported = {
  readonly rule: string
  readonly line: number
  readonly level: Level
  readonly message: string
  readonly fix?: string
  readonly quote: string
  readonly isExisting: boolean
}

type Failure = { readonly rule: string; readonly reason: string }

export type FileReport = {
  readonly path: string
  readonly findings: readonly Reported[]
  readonly failures: readonly Failure[]
}

type CheckOptions = {
  readonly scope: Scope
  readonly previous?: string | undefined
  readonly imported: () => Promise<ReadonlySet<string>>
  readonly call?: Call
  readonly roles?: readonly string[]
  readonly skip?: readonly string[]
}

const EXPECT = /^\s*<!--\s*rulebook-expect\s+(\S+)\s*-->\s*$/
const MAX_EDIT_LENGTH = 1_000
const MAX_QUOTE_LENGTH = 500

function quoted(line = ''): string {
  return line.length > MAX_QUOTE_LENGTH ? `${line.slice(0, MAX_QUOTE_LENGTH)}…` : line
}

function matches(globs: readonly string[], path: string): boolean {
  return globs.some((glob) => globRegExp(glob).test(path))
}

const regExps = new Map<string, RegExp>()

export function globRegExp(glob: string): RegExp {
  const known = regExps.get(glob)
  if (known !== undefined) return known
  const { source, flags } = picomatch.makeRe(glob, { dot: true, posix: true, strictSlashes: true })
  const regExp = new RegExp(`${glob.startsWith('@') ? '(?=@)' : '(?!@)'}${source}`, flags)
  regExps.set(glob, regExp)
  return regExp
}

export function displayPath(settings: Settings, file: string): string {
  if (file.startsWith('@')) return file
  for (const [name, { folder }] of Object.entries(settings.messages)) {
    if (folder !== undefined && isInside(folder, file)) return `@${name}/${relative(folder, file)}`
  }
  return isInside(settings.root, file) ? relative(settings.root, file) : file
}

function isRulebookSource(settings: Settings, file: string): boolean {
  return settings.configs.some((config) => config.file === file || Object.values(config.plugins).some((folder) => isInside(folder, file)))
}

function syntaxFlags(text: string, previous: string | undefined): readonly Flag[] {
  const problem = syntaxProblem(text)
  if (problem === undefined) return []
  const wasParsed = previous === undefined || syntaxProblem(previous) === undefined
  return [{ rule: 'rulebook/syntax-errors', line: problem.line, level: 'error', message: problem.message, ...(wasParsed ? { isWhole: true as const } : {}) }]
}

function filled(text: string, data: Finding['data']): string {
  return text.replace(/\{\{([^{}]+?)\}\}/gu, (placeholder, name: string) => data?.[name.trim()] ?? placeholder)
}

export function isCovered(settings: Settings, rules: readonly LoadedRule[], file: string): boolean {
  const path = displayPath(settings, file)
  return rules.some((rule) => covers(rule, path, false))
}

export function hasFinishRule(rules: readonly LoadedRule[]): boolean {
  return rules.some((rule) => covers(rule, FINISH, false, rule.roles))
}

function isRuleTest(settings: Settings, file: string): boolean {
  return settings.configs.some((config) => isInside(config.dir, file) && matches(config.tests, relative(config.dir, file)))
}

export function isPrompt(settings: Settings, file: string): boolean {
  return isInside(settings.root, file) && matches(settings.files, relative(settings.root, file))
}

export async function checkFile(settings: Settings, rules: readonly LoadedRule[], file: string, text: string, options: CheckOptions): Promise<FileReport | undefined> {
  const path = displayPath(settings, file)
  const isMessage = path.startsWith('@')
  const ruleTest = !isMessage && isRuleTest(settings, file)
  const configured = ruleTest || (!isMessage && isPrompt(settings, file))
  const isMemory = !isMessage && isClaudeMd(file)
  const imported = !isMessage && !(configured && isMemory) && isMarkdown(file) && existsSync(file) && (await options.imported()).has(realpathSync(file))
  const covered = rules.filter((rule) => inScope(rule, options) && covers(rule, path, configured || imported, options.roles))
  const linted = !isMessage && !ruleTest ? coveringLinters(settings.linters.filter((name) => !isSkipped(options.skip, name)), settings.programs, file, text, settings.root) : []
  const isSource = !isMessage && isRulebookSource(settings, file)
  const isScript = isSource && file.endsWith('.ts')
  if (!configured && !imported && !isScript && covered.length === 0 && linted.length === 0) return undefined
  const written = text.split('\n')
  const isDoc = imported || isMemory
  const mayExpect = text.includes('rulebook-expect')
  const claudeMd = isDoc || ruleTest || (mayExpect && written.some((line) => EXPECT.test(line))) ? readClaudeMd(text) : undefined
  const memory = isDoc ? claudeMd : undefined
  const before = options.previous === undefined || !isDoc ? options.previous : readClaudeMd(options.previous).lines.join('\n')
  const prompt: CheckedFile = {
    root: settings.root,
    path,
    ...(memory === undefined ? { text, lines: written } : { text: memory.lines.join('\n'), lines: memory.lines }),
    ...(before === undefined ? {} : { previous: { text: before, lines: before.split('\n') } }),
    ...(path === COMMAND ? { shell: shellOf(text, options.call?.cwd ?? settings.root) } : {}),
    ...(options.call === undefined ? {} : { call: options.call }),
  }
  const doc = memory === undefined ? undefined : { file, imports: memory.imports }
  const expectations = mayExpect ? expectationsOf(written, claudeMd?.lines ?? []) : []
  const expected = new Set(expectations.map(({ rule }) => rule))
  const chosen = ruleTest ? rules.filter((rule) => inScope(rule, options) && expected.has(rule.id)) : covered
  const wrote = options.previous === undefined ? undefined : linesWritten(options.previous, written)
  const changed = wrote === undefined ? undefined : [...wrote].filter((line) => written[line - 1]?.trim() !== '')

  const linting = Promise.all((options.scope === 'edit' ? linted : []).map((linter) => linterFlags(linter, file, text, settings.timeout)))
  const longest = Math.max(0, ...chosen.flatMap((rule) => (rule.kind === 'agentic' ? [rule.timeout] : [])))
  const askModel = (rule: AgenticRule, shared: AbortSignal | undefined): Promise<readonly Finding[]> => {
    const ask = (deadline: AbortSignal) => (isJev(rule.model) ? runJev(rule, prompt, deadline) : runAgentic(rule, prompt, settings.root, changed, deadline))
    if (shared !== undefined) return ask(shared)
    return isJev(rule.model) ? within(rule.timeout, ask) : withSlot(() => within(rule.timeout, ask))
  }
  const runChosen = (shared?: AbortSignal) => Promise.all(chosen.map(async (rule) => {
    try {
      const found = rule.kind === 'static' ? await timed(rule.id, () => rule.check(prompt, doc)) : await timedModel(rule.id, () => askModel(rule, shared))
      return { rule, found: validFindings(rule.id, prompt, found) }
    } catch (error) {
      return { rule, failure: error instanceof Error ? error.message : String(error) }
    }
  }))
  await loadedInTurn(() => Promise.allSettled(chosen.map((rule) => (rule.kind === 'static' ? rule.load?.(prompt) : undefined))))
  const runs = await (options.scope === 'edit' && longest > 0 ? within(longest, runChosen) : runChosen())

  const lints = await linting
  const isGuarding = (rule: LoadedRule) => rule.failurePolicy === 'fail' && !isSource
  const failures = [...runs.flatMap((run) => ('failure' in run && !isGuarding(run.rule) ? [{ rule: run.rule.id, reason: run.failure }] : [])), ...lints.flatMap((lint) => lint.failures)]
  const levelOfRule = ({ level }: LoadedRule): Level => (level === 'off' || (level === 'ask' && options.call === undefined) ? 'error' : level)
  const refused = runs.flatMap((run) => ('failure' in run && isGuarding(run.rule) ? [{ line: 1, message: `The rule did not run: ${run.failure}`, rule: run.rule.id, level: levelOfRule(run.rule), isWhole: true as const }] : []))
  const found = [...(isScript ? syntaxFlags(text, options.previous) : []), ...refused, ...runs.flatMap((run) => ('found' in run ? run.found.map(({ line, message, data, isWhole }) => ({ line, message: filled(message ?? run.rule.message ?? run.rule.description, data), rule: run.rule.id, level: levelOfRule(run.rule), ...(run.rule.fix === undefined ? {} : { fix: filled(run.rule.fix, data) }), ...(isWhole === true ? { isWhole } : {}) })) : [])), ...lints.flatMap((lint) => lint.flags)]
  const unscoped = new Set(rules.filter((rule) => !inScope(rule, options)).map(({ id }) => id))
  const flagged: readonly Flag[] = ruleTest ? ruleTestFindings(found, expectations.filter(({ rule }) => !unscoped.has(rule)), written.findLastIndex((line) => line.trim() !== '') + 1) : [...found, ...expectations.map((expectation) => ({ rule: 'rulebook/expect-comments', line: expectation.line, level: 'error' as const, message: 'A rulebook-expect comment works only in a rule test. Remove it.' }))]

  return {
    path,
    failures,
    findings: flagged
      .map(({ isWhole, ...finding }) => {
        const quote = finding.quote ?? quoted(written[finding.line - 1])
        const isExisting = wrote !== undefined && isWhole !== true && !wrote.has(finding.line)
        return { ...finding, quote, isExisting, level: isExisting && finding.level !== 'warning' && finding.level !== 'shadow' ? levelOf(settings.existingErrors) : finding.level }
      })
      .sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)),
  }
}

export async function lintProject(groups: ReadonlyMap<Settings, readonly string[]>, reports: readonly FileReport[], only?: readonly string[]): Promise<readonly FileReport[]> {
  const linters = new Map<string, { readonly linter: ProjectLinter; readonly settings: Settings; readonly timeout: number }>()
  for (const [settings, files] of groups) {
    for (const linter of projectLinters(settings.linters, settings.programs, files, settings.root)) {
      const key = `${linter.name}\0${linter.config ?? ''}`
      const known = linters.get(key)
      linters.set(key, known === undefined ? { linter, settings, timeout: settings.timeout } : { ...known, linter: { ...known.linter, files: [...known.linter.files, ...linter.files] }, timeout: Math.max(known.timeout, settings.timeout) })
    }
  }
  const runs = await Promise.all([...linters.values()].map(async ({ linter, settings, timeout }) => {
    try {
      return { linter, settings, found: await lintFolder(linter, timeout) }
    } catch (error) {
      return { linter, settings, failure: error instanceof Error ? error.message : String(error) }
    }
  }))
  const merged = new Map(reports.map(({ path, findings, failures }) => [path, { path, findings: [...findings], failures: [...failures] }]))
  const reportOf = (path: string): { path: string; findings: Reported[]; failures: Failure[] } => {
    const report = merged.get(path) ?? { path, findings: [], failures: [] }
    merged.set(path, report)
    return report
  }
  const lines = new Map<string, readonly string[]>()
  for (const run of runs) {
    if ('failure' in run) {
      reportOf(displayPath(run.settings, run.linter.config ?? run.linter.folder) || '.').failures.push({ rule: run.linter.name, reason: run.failure })
      continue
    }
    const linted = new Set(run.linter.files)
    for (const { file, line, level, rule, message } of run.found) {
      if (!linted.has(file) || (only !== undefined && !only.includes(file))) continue
      const path = displayPath(run.settings, file)
      if (!lines.has(file)) lines.set(file, existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [])
      reportOf(path).findings.push({ rule, line, message, level, quote: quoted(lines.get(file)?.[line - 1]), isExisting: false })
    }
  }
  return [...merged.values()].map((report) => ({ ...report, findings: report.findings.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)) }))
}

async function linterFlags(linter: Covering, file: string, text: string, timeout: number): Promise<{ readonly flags: readonly Flag[]; readonly failures: readonly Failure[] }> {
  try {
    const found = await lintText(linter, file, text, timeout)
    return { flags: found.map(({ file: flagged, line, level, rule, message }) => (flagged === file ? { line, rule, message, level } : { line: 1, rule, level, message: `This write breaks ${relative(linter.root, flagged)}, line ${line}: ${message}`, isWhole: true as const, quote: '' })), failures: [] }
  } catch (error) {
    return { flags: [], failures: [{ rule: linter.name, reason: error instanceof Error ? error.message : String(error) }] }
  }
}

async function within<T>(timeout: number, run: (deadline: AbortSignal) => Promise<T>): Promise<T> {
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(new Error(`it ran past ${seconds(timeout)}`)), timeout)
  try {
    return await run(deadline.signal)
  } finally {
    clearTimeout(timer)
  }
}

function covers(rule: LoadedRule, path: string, isPrompt: boolean, roles: readonly string[] = []): boolean {
  return rule.level !== 'off' && (rule.roles === undefined || rule.roles.some((role) => roles.includes(role))) && (rule.files === undefined ? isPrompt : matches(rule.files, path))
}

function inScope(rule: LoadedRule, { scope, skip }: CheckOptions): boolean {
  if (isSkipped(skip, rule.id) || (rule.kind === 'agentic' && isSkipped(skip, 'agentic'))) return false
  return scope !== 'edit' || rule.runs === 'always'
}

export function isSkipped(skip: readonly string[] | undefined, name: string): boolean {
  return skip?.some((skipped) => name === skipped || name.startsWith(`${skipped}/`)) ?? false
}

type Expectation = { readonly rule: string; readonly line: number; readonly target: number }

function expectationsOf(written: readonly string[], shown: readonly string[]): readonly Expectation[] {
  const expectations: Expectation[] = []
  const waiting: { rule: string; line: number }[] = []
  written.forEach((text, index) => {
    const rule = EXPECT.test(shown[index] ?? '') ? undefined : EXPECT.exec(text)?.[1]
    if (rule !== undefined) waiting.push({ rule, line: index + 1 })
    else for (const expectation of waiting.splice(0)) expectations.push({ ...expectation, target: index + 1 })
  })
  return [...expectations, ...waiting.map((expectation) => ({ ...expectation, target: written.length + 1 }))]
}

function linesWritten(previous: string, written: readonly string[]): ReadonlySet<number> {
  const before = withoutFinalBlank(previous.split('\n'))
  const after = withoutFinalBlank(written)
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1
  let end = 0
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1
  const oldMiddle = before.slice(start, before.length - end)
  const newMiddle = after.slice(start, after.length - end)
  const parts = unmatchedLines(oldMiddle, newMiddle) > MAX_EDIT_LENGTH ? undefined : diffArrays(oldMiddle, newMiddle, { maxEditLength: MAX_EDIT_LENGTH })
  if (parts === undefined) return new Set(written.map((_, index) => index + 1))
  const lines = new Set<number>()
  let line = start + 1
  for (const { added, removed, count } of parts) {
    if (removed) continue
    if (added) for (let each = line; each < line + count; each += 1) lines.add(each)
    line += count
  }
  return lines
}

function withoutFinalBlank(lines: readonly string[]): readonly string[] {
  return lines.at(-1) === '' ? lines.slice(0, -1) : lines
}

function unmatchedLines(before: readonly string[], after: readonly string[]): number {
  const unpaired = new Map<string, number>()
  for (const line of before) unpaired.set(line, (unpaired.get(line) ?? 0) + 1)
  let paired = 0
  for (const line of after) {
    const count = unpaired.get(line) ?? 0
    if (count === 0) continue
    unpaired.set(line, count - 1)
    paired += 1
  }
  return before.length + after.length - 2 * paired
}

export async function exampleReports(settings: Settings, rules: readonly LoadedRule[], only?: ReadonlySet<string>): Promise<readonly FileReport[]> {
  const reports: FileReport[] = []
  for (const rule of rules) {
    if (rule.kind !== 'static' || rule.examples === undefined || (only !== undefined && !only.has(rule.source))) continue
    const { examples } = rule
    if (examples.valid.length === 0 && examples.invalid.length === 0) continue
    const isOwn = (source: string): boolean => only !== undefined || isInside(settings.root, source)
    const isProven = isOwn(rule.source)
    const commandRules = examples.as === 'command' ? rules.filter((other) => (isProven || isOwn(other.source)) && covers(other, COMMAND, false, rule.roles)) : []
    if (!isProven && commandRules.length === 0) continue
    const source = readFileSync(rule.source, 'utf8').split('\n')
    const lineOf = (key: 'valid' | 'invalid', example: string): number => {
      const start = Math.max(0, source.findIndex((line) => line.startsWith(`${key}:`)))
      const found = source.findIndex((line, index) => index >= start && line.includes(example.split('\n')[0] ?? example))
      return (found === -1 ? start : found) + 1
    }
    const findings: Reported[] = []
    const flag = (key: 'valid' | 'invalid', example: string, message: string): void => {
      const line = lineOf(key, example)
      findings.push({ rule: 'rulebook/examples', line, level: 'error', message, quote: source[line - 1] ?? '', isExisting: false })
    }
    if (isProven) for (const example of examples.invalid) {
      if ((await rule.check(exampleFile(settings, examples.as, example), undefined)).length === 0) flag('invalid', example, `${rule.id} does not flag this invalid example. Widen the rule, or move the example to valid.`)
    }
    for (const example of examples.valid) {
      const file = exampleFile(settings, examples.as, example)
      if (isProven && (await rule.check(file, undefined)).length > 0) flag('valid', example, `${rule.id} flags this valid example. Narrow the rule, or move the example to invalid.`)
      for (const other of commandRules) {
        if (other.id !== rule.id && other.kind === 'static' && (await other.check(file, undefined)).length > 0) flag('valid', example, `${other.id} refuses this valid example of ${rule.id}, so the two rules contradict each other. Narrow one of them.`)
      }
    }
    reports.push({ path: displayPath(settings, rule.source), findings, failures: [] })
  }
  return reports
}

export function exampleFile(settings: Settings, as: NonNullable<StaticRule['examples']>['as'], example: string): CheckedFile {
  const root = settings.root
  if (as === 'command') return { root, path: COMMAND, text: example, lines: example.split('\n'), shell: shellOf(example, root) }
  if (as === 'path') return { root, path: example, text: '', lines: [''], call: { tool: 'Write', input: { file_path: example }, cwd: root } }
  const text = as === 'trace' ? example.split(' -> ').join('\n') : example
  return { root, path: as === 'trace' ? FINISH : '.', text, lines: text.split('\n') }
}

function shellOf(text: string, cwd: string): ParsedShell {
  const shell = parseShell(text)
  return { ...shell, commands: shell.commands.map((command) => ({ ...command, folder: resolve(cwd, command.folder.replace(/^(~|\$HOME)(?=\/|$)/, homedir())) })) }
}

type Flag = Omit<Reported, 'isExisting' | 'quote'> & { readonly isWhole?: true; readonly quote?: string }

function ruleTestFindings(found: readonly Flag[], expectations: readonly Expectation[], lastLine: number): readonly Flag[] {
  const open = [...expectations]
  const isWhole = (expectation: Expectation): boolean => expectation.target > lastLine
  const unexpected = found.filter((finding) => {
    const index = open.findIndex((expectation) => expectation.rule === finding.rule && (finding.isWhole === true ? isWhole(expectation) : !isWhole(expectation) && expectation.target === finding.line))
    if (index === -1) return true
    open.splice(index, 1)
    return false
  })
  return [
    ...unexpected.map((finding) => ({ ...finding, level: 'error' as const, message: `${finding.message} (no rulebook-expect comment expects this flag)` })),
    ...open.map((expectation) => ({ rule: expectation.rule, line: expectation.line, level: 'error' as const, message: `This rulebook-expect comment expects ${expectation.rule} to flag ${isWhole(expectation) ? 'the whole file' : `line ${expectation.target}`}, and it does not.` })),
  ]
}

function validFindings(rule: string, file: CheckedFile, found: readonly Finding[]): readonly Finding[] {
  for (const finding of found) {
    if (!Number.isInteger(finding.line) || finding.line < 1 || finding.line > file.lines.length) throw new Error(`${rule} flagged line ${finding.line}, which ${file.path} does not have`)
    if (finding.message !== undefined && (typeof finding.message !== 'string' || finding.message.trim() === '')) throw new Error(`${rule} flagged line ${finding.line} with a blank message. Write the message, or leave it out to show the rule's description`)
  }
  return found
}
