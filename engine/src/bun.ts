import ignore from 'ignore'
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { isRecord, isStrings } from './config.ts'
import type { LinterFinding } from './linters.ts'
import { confirming, learnAlone, learnFiles, learnNeeds, learnWhole, planOf, type Project } from './known-types.ts'
import { DATA, filesReached, SCRIPTS } from './imports.ts'
import { oneLine, run, type Program } from './program.ts'
import { withTurn } from './slots.ts'
import { savedTypes } from './state.ts'

const SETTINGS = 'bunfig.toml'
const TYPES = 'tsconfig.json'
const ALONE = 'tsconfig.rulebook.json'
const OLDEST = '1.5.0'
const CHANGES_NAMED = 5
const UNUSED_MAY_COME = ['--noUnusedLocals', 'false', '--noUnusedParameters', 'false']
const UNUSED_CODES = ['TS6133', 'TS6138', 'TS6192', 'TS6196', 'TS6198', 'TS6199', 'TS6205']

const STOPPED = /^note: Stopped before type checking/m

type Output = { readonly stdout: string; readonly stderr: string }
type EslintReport = readonly { readonly filePath: string; readonly messages: readonly { readonly ruleId: string | null; readonly severity: number; readonly message: string; readonly line?: number }[] }[]
type OxlintReport = { readonly diagnostics: readonly { readonly code?: string; readonly severity: string; readonly message: string; readonly help?: string; readonly filename: string; readonly labels: readonly { readonly span: { readonly line: number } }[] }[] }

export function bunProgram(): Program {
  if (Bun.semver.order(Bun.version, OLDEST) < 0) throw new Error(`it needs Bun ${OLDEST} or newer, and this rulebook runs on Bun ${Bun.version}.`)
  return { path: process.execPath, command: [process.execPath], env: { BUN_BE_BUN: '1', GITHUB_ACTIONS: '' } }
}

export function isBunConfig(file: string): boolean {
  if (basename(file) !== SETTINGS) return true
  return /^\s*\[(lint|fmt)[.\]]/m.test(readFileSync(file, 'utf8'))
}

export async function bunText(program: Program, folder: string, root: string, file: string, text: string, timeout: number): Promise<readonly LinterFinding[]> {
  if (!SCRIPTS.includes(extname(file))) return formatOfData(program, folder, root, file, text, timeout)
  const [linted, checked] = await Promise.allSettled([lintOfText(program, folder, root, file, text, timeout), typesOfText(program, root, file, text, timeout)])
  if (linted.status === 'rejected') throw linted.reason
  if (linted.value.some(({ rule }) => rule === 'bun/syntax')) return linted.value
  if (checked.status === 'fulfilled') return [...linted.value, ...checked.value]
  if (linted.value.some(({ level }) => level === 'error')) return linted.value
  throw checked.reason
}

export async function bunFolder(program: Program, folder: string, root: string, files: readonly string[], timeout: number): Promise<readonly LinterFinding[]> {
  const scripts = files.filter((file) => SCRIPTS.includes(extname(file)))
  const projects = new Set(scripts.flatMap((file) => typesFolder(file, root, 'outermost') ?? []))
  const data = files.filter((file) => DATA.includes(extname(file)))
  const [linted, checked, formatted] = await Promise.all([
    scripts.length === 0 ? [] : run(program, ['lint', '--no-script', '--all', '--format', 'json', '--no-error-on-unmatched-pattern', '.'], folder, undefined, timeout, [0, 1]).then(({ stdout }) => lintFindings(folder, root, stdout)),
    Promise.all([...projects].map((project) => typesOfProject(program, project, ['--build'], timeout))),
    formatOfFiles(program, folder, root, data, timeout),
  ])
  const unparsed = new Set(linted.flatMap(({ file, rule }) => (rule === 'bun/syntax' ? [file] : [])))
  const types = checked.flat().filter(({ file }) => !unparsed.has(file))
  return [...withoutKnownUnused(linted, types), ...types, ...formatted]
}

// loopFindings alone looks for loops, because Bun follows every import of a text on stdin and then misses the loop that text closes.
async function lintOfText(program: Program, folder: string, root: string, file: string, text: string, timeout: number): Promise<readonly LinterFinding[]> {
  if (isIgnored(file, root, 'lint')) return []
  const [{ stdout }, loops] = await Promise.all([
    run(program, ['lint', '--no-script', '--no-type-aware', '--no-warn-ignored', '--rule', 'import/no-cycle: off', '--stdin', `--stdin-filename=${file}`, '--format', 'json'], folder, text, timeout, [0, 1]),
    loopFindings(program, folder, root, file, text, timeout),
  ])
  return [...lintFindings(folder, root, stdout), ...loops].map((finding) => ({ ...finding, file }))
}

async function loopFindings(program: Program, folder: string, root: string, file: string, text: string, timeout: number): Promise<readonly LinterFinding[]> {
  const reached = filesReached(root, file, text)
  if (!reached.has(file)) return []
  const copy = realpathSync(mkdtempSync(join(tmpdir(), 'rulebook-loop-')))
  try {
    for (const source of reached) {
      const copied = join(copy, relative(root, source))
      mkdirSync(dirname(copied), { recursive: true })
      if (source !== file) copyFileSync(source, copied)
      for (let above = dirname(source); above.startsWith(root); above = dirname(above)) linkConfigs(above, join(copy, relative(root, above)))
    }
    writeFileSync(join(copy, relative(root, file)), text)
    const { stdout } = await run(program, ['lint', '--no-script', '--no-type-aware', '--no-warn-ignored', '--format', 'json', relative(folder, file)], join(copy, relative(root, folder)), undefined, timeout, [0, 1])
    return lintFindings(copy, copy, stdout).filter(({ rule }) => isLoop(rule))
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}

function isLoop(rule: string): boolean {
  return /^bun\/import(-x)?\/no-cycle$/.test(rule)
}

function linkConfigs(from: string, to: string): void {
  for (const name of readdirSync(from)) if (/^(\..*|.*\.(json|toml|config\.[cm]?[jt]s)|node_modules)$/.test(name) && name !== '.git' && !existsSync(join(to, name))) symlinkSync(join(from, name), join(to, name))
}

function lintFindings(folder: string, root: string, stdout: string): readonly LinterFinding[] {
  const formats = new Map<string, { line: number; change: string }[]>()
  const findings = reported(folder, JSON.parse(stdout) as EslintReport | OxlintReport).filter(({ file, line, rule, message }) => {
    if (rule !== 'bun/format') return true
    if (!formats.has(file)) formats.set(file, [])
    formats.get(file)?.push({ line, change: message })
    return false
  })
  return [...findings, ...[...formats].flatMap(([file, changes]) => (isIgnored(file, root, 'fmt') ? [] : [formatFinding(file, changes)]))]
}

function reported(folder: string, report: EslintReport | OxlintReport): readonly LinterFinding[] {
  if ('diagnostics' in report) return report.diagnostics.map(({ code, severity, message, help, filename, labels }) => ({ file: resolve(folder, filename), line: labels[0]?.span.line ?? 1, level: severity === 'error' ? 'error' : 'warning', rule: code === undefined ? unnamedRule(message) : oxlintRule(code), message: oneLine(help === undefined ? message : `${message} help: ${help}`) }))
  return report.flatMap(({ filePath, messages }) => messages.map(({ ruleId, severity, message, line = 1 }) => ({ file: resolve(folder, filePath), line, level: severity === 2 ? ('error' as const) : ('warning' as const), rule: ruleId === null ? unnamedRule(message) : `bun/${ruleId.replace(/^bun\//, '')}`, message: oneLine(message) })))
}

function unnamedRule(message: string): string {
  return /^Unused \S+-(disable|enable)\b/.test(message) ? 'bun/report-unused-disable-directives' : 'bun/syntax'
}

function oxlintRule(code: string): string {
  const match = /^([^(]+)\((.+)\)$/.exec(code)
  if (match === null) return 'bun/syntax'
  return match[1] === 'eslint' || match[1] === 'bun' ? `bun/${match[2]}` : `bun/${match[1]}/${match[2]}`
}

function formatFinding(file: string, changes: readonly { readonly line: number; readonly change: string }[]): LinterFinding {
  const inOrder = changes.toSorted((a, b) => a.line - b.line)
  const named = inOrder.slice(0, CHANGES_NAMED).map(({ line, change }) => `line ${line}: ${change}`)
  const rest = changes.length - named.length
  return { file, line: inOrder[0]?.line ?? 1, level: 'error', rule: 'bun/format', message: `Format the file as Bun does. ${named.join(', ')}${rest === 0 ? '' : `, and ${rest} more`}.` }
}

function withoutKnownUnused(linted: readonly LinterFinding[], types: readonly LinterFinding[]): readonly LinterFinding[] {
  const known = new Set(types.flatMap(({ file, line, rule }) => (UNUSED_CODES.includes(rule.slice('bun/'.length)) ? [`${file}:${line}`] : [])))
  return linted.filter(({ file, line, rule }) => !(rule.endsWith('no-unused-vars') && known.has(`${file}:${line}`)))
}

function typesFolder(file: string, root: string, which: 'nearest' | 'outermost'): string | undefined {
  let found: string | undefined
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    if (existsSync(join(folder, TYPES))) {
      found = folder
      if (which === 'nearest') return found
    }
    if (folder === root || dirname(folder) === folder) return found
  }
}

async function typesOfText(program: Program, root: string, file: string, text: string, timeout: number): Promise<readonly LinterFinding[]> {
  const project = typesFolder(file, root, 'nearest')
  if (project === undefined) return []
  const base = file.startsWith(`${root}/`) ? root : project
  const copies = join(realpathSync(tmpdir()), `rulebook-types-${process.getuid?.() ?? 0}`)
  mkdirSync(copies, { recursive: true, mode: 0o700 })
  const copy = join(copies, new Bun.CryptoHasher('sha256').update(base).digest('hex').slice(0, 16))
  return withTurn(`${copy}.sqlite`, async () => {
    linkProject(base, copy, file, text)
    const written = join(copy, relative(base, file))
    const places: Project = { base, copy, folder: project }
    const plan = planOf(places, file)
    const found = (plan.check === 'alone' ? await typesAlone(program, places, file, text, plan.beside, timeout) : undefined) ?? (await typesInWhole(program, places, file, text, plan.check === 'listed', timeout))
    return found.filter((finding) => finding.file === written).map((finding) => ({ ...finding, file, message: finding.message.replaceAll(copy, base) }))
  })
}

// Undefined when an error in another file stopped Bun before it checked the types.
async function typesAlone(program: Program, places: Project, file: string, text: string, beside: readonly string[], timeout: number): Promise<readonly LinterFinding[] | undefined> {
  const from = join(places.copy, relative(places.base, places.folder))
  const written = join(places.copy, relative(places.base, file))
  const checkWith = async (files: readonly string[]) => {
    writeFileSync(join(from, ALONE), JSON.stringify({ extends: `./${TYPES}`, compilerOptions: { composite: false, incremental: false }, include: [], files: [written, ...files] }))
    const output = await check(program, from, [...UNUSED_MAY_COME, '--timing', '--listFiles', '--no-follow-imports', '--project', ALONE, relative(from, written)], timeout)
    if (STOPPED.test(output.stderr)) return undefined
    learnAlone(places, file, text, filesLoaded(output.stderr))
    return { findings: typeFindings(from, output).findings.filter((finding) => finding.file === written), loaded: filesListed(output.stdout) }
  }
  const first = await checkWith(beside)
  if (first === undefined || first.findings.length === 0) return first?.findings
  const next = confirming(places, file, first.findings.map(({ message }) => message), first.loaded)
  if (next === undefined) return first.findings
  if (next.check !== 'alone') return typesInWhole(program, places, file, text, next.check === 'listed', timeout)
  const second = await checkWith([...beside, ...next.beside])
  if (second !== undefined && JSON.stringify(second.findings) !== JSON.stringify(first.findings)) learnNeeds(places, file, next.beside)
  return second?.findings
}

// With --listFiles Bun loads every file again, so rulebook asks for the list only when it needs one.
async function typesInWhole(program: Program, places: Project, file: string, text: string, isListed: boolean, timeout: number): Promise<readonly LinterFinding[]> {
  const from = join(places.copy, relative(places.base, places.folder))
  const written = join(places.copy, relative(places.base, file))
  const results = savedTypes(places.folder)
  mkdirSync(dirname(results), { recursive: true })
  const learn = (findings: readonly LinterFinding[], { stdout, stderr }: Output): void => {
    if (isListed) learnFiles(places, file, text, filesListed(stdout))
    else learnWhole(places, file, text, filesLoaded(stderr), findings.some((finding) => finding.file === written))
  }
  return typesOfProject(program, from, ['--incremental', '--tsBuildInfoFile', results, '--timing', ...(isListed ? ['--listFiles'] : [])], timeout, written, learn)
}

function check(program: Program, project: string, flags: readonly string[], timeout: number): Promise<Output> {
  return run(program, ['check', '--no-script', '--no-pretty', '--all', ...flags], project, undefined, timeout, [0, 1])
}

function filesListed(stdout: string): readonly string[] {
  return stdout.split('\n').filter(isAbsolute)
}

function filesLoaded(stderr: string): number {
  const count = /^\s*(\d+) files? loaded in/m.exec(stderr)?.[1]
  if (count === undefined) throw new Error('bun check --timing named no number of files it loaded')
  return Number(count)
}

async function typesOfProject(program: Program, project: string, args: readonly string[], timeout: number, written?: string, learn?: (findings: readonly LinterFinding[], output: Output) => void): Promise<readonly LinterFinding[]> {
  const unused = written === undefined ? [] : UNUSED_MAY_COME
  const output = await check(program, project, [...unused, ...args], timeout)
  const { findings, stopped } = typeFindings(project, output)
  if (stopped === undefined) {
    learn?.(findings, output)
    return findings
  }
  const broken = new Set(findings.map(({ file }) => file))
  if (broken.size === 0 || [...broken].some((file) => !SCRIPTS.includes(extname(file)))) throw new Error(stopped)
  if (written !== undefined && broken.has(written)) return findings
  if ([...broken].some(declaresGlobals)) {
    if (written === undefined) return findings
    throw new Error(stopped)
  }
  const { stdout } = await run(program, ['check', '--no-script', '--build', '--listFilesOnly'], project, undefined, timeout, [0, 1])
  const real = realpathSync(project)
  const parsed = stdout.split('\n').flatMap((line) => (isAbsolute(line) && !line.includes('/node_modules/') ? [join(project, relative(real, line))] : [])).filter((file) => !broken.has(file))
  if (written !== undefined && !parsed.includes(written)) return []
  const named = written === undefined ? parsed : parsed.filter((file) => file === written || declaresGlobals(file))
  if (named.length === 0) return findings
  const rest = typeFindings(project, await check(program, project, [...unused, '--no-follow-imports', '--project', TYPES, ...named.map((file) => relative(project, file))], timeout))
  if (rest.stopped !== undefined) throw new Error(rest.stopped)
  return [...findings, ...rest.findings]
}

function declaresGlobals(file: string): boolean {
  return /\.d\.[cm]?ts$/.test(file) || /\bdeclare\s+(global|module)\b/.test(readFileSync(file, 'utf8'))
}

function linkProject(base: string, copy: string, file: string, text: string): void {
  let folder = ''
  for (const step of relative(base, file).split('/')) {
    const [from, to] = [join(base, folder), join(copy, folder)]
    if (lstatSync(to, { throwIfNoEntry: false })?.isDirectory() !== true) {
      rmSync(to, { force: true })
      mkdirSync(to, { mode: 0o700 })
    }
    const wanted = new Set((existsSync(from) ? readdirSync(from) : []).filter((name) => name !== step && name !== '.git'))
    for (const entry of readdirSync(to, { withFileTypes: true })) {
      if (wanted.has(entry.name) && entry.isSymbolicLink()) wanted.delete(entry.name)
      else if (entry.name !== step) rmSync(join(to, entry.name), { recursive: true })
    }
    for (const name of wanted) symlinkSync(join(from, name), join(to, name))
    folder = join(folder, step)
  }
  const pending = join(copy, folder)
  rmSync(pending, { force: true, recursive: true })
  writeFileSync(pending, text)
}

function typeFindings(folder: string, { stdout, stderr }: Output): { readonly findings: readonly LinterFinding[]; readonly stopped?: string } {
  const findings: { file: string; line: number; level: 'error'; rule: string; message: string }[] = []
  for (const line of stdout.split('\n').filter((line) => line.trim() !== '')) {
    const match = /^(.+)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(line)
    const last = findings.at(-1)
    if (match !== null) findings.push({ file: resolve(folder, match[1] ?? ''), line: Number(match[2]), level: 'error', rule: `bun/${match[3]}`, message: match[4] ?? '' })
    else if (line.startsWith(' ') && last !== undefined) last.message = `${last.message} ${line.trim()}`
    else if (!isAbsolute(line) && !line.startsWith('bundled:///')) throw new Error(`the type check stopped: ${line}`)
  }
  if (!STOPPED.test(stderr)) return { findings }
  const first = findings[0]
  return { findings, stopped: `the type check stopped at an error${first === undefined ? '' : ` in ${relative(folder, first.file)} on line ${first.line}: ${first.rule.slice('bun/'.length)} ${first.message}`}` }
}

async function formatOfData(program: Program, folder: string, root: string, file: string, text: string, timeout: number): Promise<readonly LinterFinding[]> {
  if (settingsOf(file, root, 'fmt') === undefined || isIgnored(file, root, 'fmt')) return []
  const { code, stdout, stderr } = await run(program, ['fmt', '--no-script', `--stdin-filepath=${file}`], folder, text, timeout, [0, 2])
  if (code === 2) {
    const place = /at (.+):(\d+):\d+/.exec(stderr)
    const reason = /^error: (.*)$/m.exec(stderr)?.[1]
    if (place === null || reason === undefined || basename(place[1] ?? '') !== basename(file)) throw new Error(oneLine(stderr))
    return [{ file, line: Number(place[2]), level: 'error', rule: 'bun/syntax', message: reason }]
  }
  if (stdout === text) return []
  const [written, formatted] = [text.split('\n'), stdout.split('\n')]
  const changed = written.findIndex((line, index) => line !== formatted[index])
  const line = changed === -1 ? written.length : changed + 1
  return [formatFinding(file, [{ line, change: `Write \`${formatted[line - 1] ?? ''}\`` }])]
}

async function formatOfFiles(program: Program, folder: string, root: string, files: readonly string[], timeout: number): Promise<readonly LinterFinding[]> {
  const checked = files.filter((file) => settingsOf(file, root, 'fmt') !== undefined && !isIgnored(file, root, 'fmt'))
  if (checked.length === 0) return []
  const { stdout, stderr } = await run(program, ['fmt', '--no-script', '--list-different', '--no-error-on-unmatched-pattern', ...checked.map((file) => relative(folder, file))], folder, undefined, timeout, [0, 1, 2])
  const listed = new Set([...stdout.split('\n'), ...[...stderr.matchAll(/^\s+at (.+):\d+:\d+$/gm)].map((match) => match[1] ?? '')].filter((path) => path !== '').map((path) => resolve(folder, path)))
  const unformatted = checked.filter((file) => listed.has(file))
  return (await Promise.all(unformatted.map((file) => formatOfData(program, folder, root, file, readFileSync(file, 'utf8'), timeout)))).flat()
}

type Section = 'lint' | 'fmt'

function settingsOf(file: string, root: string, section: Section): { readonly folder: string; readonly settings: Readonly<Record<string, unknown>> } | undefined {
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    const config = join(folder, SETTINGS)
    const settings = existsSync(config) ? sectionOf(config, section) : undefined
    if (settings !== undefined) return { folder, settings }
    if (folder === root || dirname(folder) === folder) return undefined
  }
}

function sectionOf(config: string, section: Section): Readonly<Record<string, unknown>> | undefined {
  try {
    const parsed: unknown = Bun.TOML.parse(readFileSync(config, 'utf8'))
    return isRecord(parsed) && isRecord(parsed[section]) ? parsed[section] : undefined
  } catch {
    return {}
  }
}

function isIgnored(file: string, root: string, section: Section): boolean {
  const found = settingsOf(file, root, section)
  const patterns = found?.settings.ignorePatterns
  if (found === undefined || !isStrings(patterns)) return false
  const path = relative(found.folder, file)
  return !isAbsolute(path) && ignore().add([...patterns]).ignores(path)
}
