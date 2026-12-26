import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { constants, tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import type { LinterName } from './api.ts'
import { checkFile, exampleFile, isSkipped, lintProject, type FileReport, type Reported } from './check.ts'
import { CONFIG_FILE, isInside, loadSettings, type Settings } from './config.ts'
import { filesBySettings, loadImportedFiles } from './files.ts'
import { isLinterInput, LINTERS, projectLinters } from './linters.ts'
import { loadRules, severityOf, type LoadedRule } from './rules.ts'

export type CommitReport = { readonly reports: readonly FileReport[]; readonly failures: readonly string[] }

const DEPENDENCIES = new Set(Object.values(LINTERS).flatMap(({ copies }) => copies.map((copy) => copy.split('/')[0] ?? copy)))
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

export async function checkStaged(root: string, skip: readonly string[]): Promise<CommitReport> {
  const unloaded = new Set<string>()
  const changes = await stagedChanges(root)
  const staged = changes.filter(({ status }) => 'ACMR'.includes(status))
  const renamed = new Map(staged.flatMap(({ status, path, from }) => (status === 'R' ? [[path, from] as const] : [])))
  const left = changes.flatMap(({ status, from }) => ('DR'.includes(status) ? [from] : []))
  const texts = await blobs(root, staged.flatMap(({ status, before, after }) => (status === 'C' ? [after] : [before, after])))
  const checked = await Promise.all(staged.map(async ({ status, path, before, after }) => {
    const text = texts.get(after)
    if (text === undefined || text.slice(0, 8000).includes('\0')) return undefined
    const file = join(root, path)
    const settings = await loadSettings(dirname(file), root)
    const { rules, failures } = await loadRules(settings)
    for (const failure of failures) unloaded.add(failure)
    return checkFile(settings, rules, file, text, { scope: 'commit', previous: status === 'C' ? undefined : texts.get(before), imported: () => loadImportedFiles(root), skip })
  }))
  const reports = checked.filter((report) => report !== undefined)
  const linters = new Set((await Promise.all([...staged.map(({ path }) => path), ...left].map((path) => lintersCovering(root, path)))).flat().filter((name) => !isSkipped(skip, name)))
  return { reports: linters.size === 0 ? reports : withAddedErrors(reports, await addedErrors(root, linters, renamed)), failures: [...unloaded] }
}

type StagedChange = { readonly status: string; readonly before: string; readonly after: string; readonly from: string; readonly path: string }

async function stagedChanges(root: string): Promise<readonly StagedChange[]> {
  const fields = await gitPaths(root, ['diff', '--cached', '--raw', '--no-abbrev', '-z'])
  const changes: StagedChange[] = []
  while (fields.length > 0) {
    const [, , before = '', after = '', status = ''] = (fields.shift() ?? '').split(' ')
    const from = fields.shift() ?? ''
    changes.push({ status: status.charAt(0), before, after, from, path: 'CR'.includes(status.charAt(0)) ? (fields.shift() ?? '') : from })
  }
  return changes
}

async function blobs(root: string, ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const run = Bun.spawn(['git', 'cat-file', '--batch'], { cwd: root, stdin: new Blob([[...new Set(ids)].map((id) => `${id}\n`).join('')]), stdout: 'pipe', stderr: 'pipe' })
  const [output, error, code] = await Promise.all([new Response(run.stdout).bytes(), new Response(run.stderr).text(), run.exited])
  if (code !== 0) throw new Error(`git cat-file --batch failed: ${error.trim()}`)
  const texts = new Map<string, string>()
  const decoder = new TextDecoder()
  for (let at = 0; at < output.length; ) {
    const end = output.indexOf(10, at)
    const [id = '', type, size] = decoder.decode(output.subarray(at, end)).split(' ')
    at = end + 1
    if (type === 'missing') continue
    if (type === 'blob') texts.set(id, decoder.decode(output.subarray(at, at + Number(size))))
    at += Number(size) + 1
  }
  return texts
}

async function lintersCovering(root: string, path: string): Promise<readonly LinterName[]> {
  const file = join(root, path)
  const { linters, programs } = await loadSettings(dirname(file), root)
  return [...projectLinters(linters, programs, [file], root).map(({ name }) => name), ...linters.filter((name) => isLinterInput(name, file, root))]
}

async function addedErrors(root: string, linters: ReadonlySet<LinterName>, renamed: ReadonlyMap<string, string>): Promise<readonly FileReport[]> {
  const copies = realpathSync(mkdtempSync(join(tmpdir(), 'rulebook-commit-')))
  const stop = (signal: (typeof SIGNALS)[number]): void => {
    rmSync(copies, { recursive: true, force: true })
    process.exit(128 + constants.signals[signal])
  }
  for (const signal of SIGNALS) process.once(signal, stop)
  try {
    const ignored = (await gitPaths(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory'])).map((path) => path.replace(/\/$/, ''))
    const tree = (await git(root, ['write-tree'])).trim()
    const after = await lintTree(root, tree, join(copies, 'commit'), linters, ignored)
    const hasErrors = after.some(({ findings }) => findings.some(({ level }) => level === 'error'))
    const before = hasErrors && (await hasHead(root)) ? await lintTree(root, 'HEAD', join(copies, 'head'), linters, ignored) : []
    const failed = new Set(before.flatMap(({ failures }) => failures.map(({ rule }) => rule)))
    const renamedTo = new Map([...renamed].map(([path, old]) => [old, path]))
    const known = new Map<string, number>()
    const keyOf = (path: string, { rule, message }: Reported): string => `${path}\0${rule}\0${message}`
    for (const { path, findings } of before) {
      for (const finding of findings.filter(({ level }) => level === 'error')) {
        const key = keyOf(renamedTo.get(path) ?? path, finding)
        known.set(key, (known.get(key) ?? 0) + 1)
      }
    }
    const added = after.map(({ path, findings, failures }) => ({
      path,
      failures,
      findings: findings.flatMap((finding) => {
        if (finding.level !== 'error') return []
        if (failed.has(finding.rule.split('/')[0] ?? '')) return [{ ...finding, level: 'warning' as const }]
        const remaining = known.get(keyOf(path, finding)) ?? 0
        known.set(keyOf(path, finding), remaining - 1)
        return remaining <= 0 ? [finding] : []
      }),
    }))
    return [...added.filter(({ findings, failures }) => findings.length > 0 || failures.length > 0), ...before.flatMap(({ path, failures }) => (failures.length === 0 ? [] : [{ path: path === '.' ? 'HEAD' : `HEAD:${path}`, findings: [], failures }]))]
  } finally {
    rmSync(copies, { recursive: true, force: true })
    for (const signal of SIGNALS) process.off(signal, stop)
  }
}

async function lintTree(root: string, tree: string, copy: string, linters: ReadonlySet<LinterName>, ignored: readonly string[]): Promise<readonly FileReport[]> {
  await extractTree(root, tree, copy)
  const paths = await gitPaths(root, ['ls-tree', '-r', '-z', '--name-only', tree])
  const included = paths.flatMap((path) => [...linters].flatMap((name) => {
    const { configs, includes } = LINTERS[name]
    return includes !== undefined && configs.includes(basename(path)) ? includes(readFileSync(join(copy, path), 'utf8')).map((include) => join(dirname(path), include)) : []
  }))
  const isInclude = (path: string): boolean => included.some((include) => isInside(include, path) || isInside(path, include))
  for (const path of ignored.filter((path) => DEPENDENCIES.has(basename(path)) || isInclude(path))) {
    const link = join(copy, path)
    if (existsSync(link)) continue
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(join(root, path), link)
  }
  const groups = await filesBySettings(root, paths.map((path) => join(root, path)))
  const reports = await lintProject(new Map([...groups].map(([settings, files]) => [{ ...settings, root: copy, linters: settings.linters.filter((name) => linters.has(name)) }, files.map((file) => join(copy, relative(root, file)))])), [])
  const bare = (text: string): string => text.replaceAll(`${copy}/`, '')
  return reports.map(({ path, findings, failures }) => ({ path, findings: findings.map((finding) => ({ ...finding, message: bare(finding.message) })), failures: failures.map((failure) => ({ ...failure, reason: bare(failure.reason) })) }))
}

async function extractTree(root: string, tree: string, copy: string): Promise<void> {
  mkdirSync(copy)
  const archive = Bun.spawn(['git', 'archive', tree], { cwd: root, stdout: 'pipe', stderr: 'pipe' })
  const extract = Bun.spawn(['tar', '-x', '-C', copy], { stdin: archive.stdout, stdout: 'ignore', stderr: 'pipe' })
  const [archived, extracted, archiveError, extractError] = await Promise.all([archive.exited, extract.exited, new Response(archive.stderr).text(), new Response(extract.stderr).text()])
  if (archived !== 0 || extracted !== 0) throw new Error(`git archive ${tree} | tar -x failed: ${`${archiveError}${extractError}`.trim()}`)
}

const STRENGTH: Readonly<Record<LoadedRule['level'], number>> = { off: 0, shadow: 1, warning: 2, ask: 3, error: 4 }

export async function weakenings(root: string, base: string): Promise<FileReport> {
  const copies = realpathSync(mkdtempSync(join(tmpdir(), 'rulebook-base-')))
  try {
    const commit = (await git(root, ['merge-base', base, 'HEAD'])).trim()
    const before = join(copies, 'base')
    await extractTree(root, commit, before)
    const folders = new Set(['', ...(await gitPaths(root, ['ls-tree', '-r', '-z', '--name-only', commit])), ...(await gitPaths(root, ['ls-files', '-z']))].flatMap((path) => (basename(path) === CONFIG_FILE ? [dirname(path) === '.' ? '' : dirname(path)] : [])))
    const findings: Reported[] = []
    const flag = (rule: string, what: string, settings: Settings): void => {
      const reason = settings.rules[rule]?.reason
      findings.push({ rule: 'rulebook/no-weakening', line: 1, level: reason === undefined ? 'error' : 'warning', quote: '', isExisting: false, message: reason === undefined ? `${rule} ${what}. Give the change a reason in the config's rules["${rule}"].reason, or undo it.` : `${rule} ${what}, because ${reason}` })
    }
    for (const folder of [...folders].sort()) {
      const was = await loadSettings(join(before, folder), before)
      const now = await loadSettings(join(root, folder), root)
      const head = new Map((await loadRules(now)).rules.map((rule) => [rule.id, rule]))
      for (const rule of (await loadRules(was)).rules) {
        if (rule.level === 'off') continue
        const after = head.get(rule.id)
        if (after === undefined) {
          flag(rule.id, `was deleted${folder === '' ? '' : ` from ${folder}`}`, now)
          continue
        }
        if (STRENGTH[after.level] < STRENGTH[rule.level]) flag(rule.id, `went from ${severityOf(rule.level)} to ${after.level === 'off' ? 'off' : severityOf(after.level)}`, now)
        if (rule.runs === 'always' && after.runs === 'manual') flag(rule.id, 'went from runs: always to runs: manual', now)
        const files = new Set(after.files ?? now.files)
        const dropped = (rule.files ?? was.files).filter((glob) => !files.has(glob))
        if (dropped.length > 0) flag(rule.id, `no longer covers ${dropped.join(', ')}`, now)
        const { roles } = after
        const freed = roles === undefined ? [] : rule.roles === undefined ? ['every agent'] : rule.roles.filter((role) => !roles.includes(role))
        if (freed.length > 0) flag(rule.id, `no longer checks ${freed.join(', ')}`, now)
        if (rule.kind !== 'static' || after.kind !== 'static' || rule.examples === undefined) continue
        for (const example of rule.examples.invalid) {
          if ((await after.check(exampleFile(now, rule.examples.as, example), undefined)).length === 0) flag(rule.id, `no longer flags the invalid example ${JSON.stringify(example)} it flagged at ${base}`, now)
        }
      }
    }
    return { path: CONFIG_FILE, findings, failures: [] }
  } finally {
    rmSync(copies, { recursive: true, force: true })
  }
}

function withAddedErrors(reports: readonly FileReport[], added: readonly FileReport[]): readonly FileReport[] {
  const merged = new Map(reports.map((report) => [report.path, report]))
  for (const { path, findings, failures } of added) {
    const report = merged.get(path) ?? { path, findings: [], failures: [] }
    merged.set(path, { path, failures: [...report.failures, ...failures], findings: [...report.findings, ...findings].sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule)) })
  }
  return [...merged.values()]
}

async function hasHead(root: string): Promise<boolean> {
  const head = Bun.spawn(['git', 'rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: root, stdout: 'ignore', stderr: 'ignore' })
  return (await head.exited) === 0
}

async function gitPaths(root: string, args: readonly string[]): Promise<string[]> {
  return (await git(root, args)).split('\0').filter((path) => path !== '')
}

async function git(root: string, args: readonly string[]): Promise<string> {
  const run = Bun.spawn(['git', ...args], { cwd: root, stdout: 'pipe', stderr: 'pipe' })
  const [text, error, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited])
  if (code !== 0) throw new Error(`git ${args.join(' ')} failed: ${error.trim()}`)
  return text
}
