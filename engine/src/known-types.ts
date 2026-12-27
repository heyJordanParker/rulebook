import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { importPaths } from './imports.ts'
import { savedKnowledge } from './state.ts'

const LOADS_KEPT = 5
const BUILT_IN = /^(any|bigint|boolean|false|never|null|number|object|string|symbol|true|undefined|unknown|void)$/
const INSTALLED = ['tsconfig.json', 'package.json', 'node_modules', 'bun.lock', 'bun.lockb', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock']

type Known = {
  /** The change times of what can bring types that came after the files were listed, and empty once a write brought some. */
  readonly stamp: string
  /** How many files each of the last checks of the whole project loaded. */
  readonly whole: readonly number[]
  /** How many files a check of each file alone loaded. */
  readonly alone: Readonly<Record<string, number>>
  readonly files: readonly string[]
  readonly packages: readonly string[]
  /** The files that give other files types those never import. */
  readonly adders: readonly string[]
  /** The adders of packages that a file turned out to need. */
  readonly needs: Readonly<Record<string, readonly string[]>>
}

type Read = Readonly<Record<string, readonly [modified: number, addsTypes: boolean]>>

export type Project = { readonly base: string; readonly copy: string; readonly folder: string }

const ADDED = /\bdeclare\s+(?:global\b|module\s+['"])/g

/** Whether a text gives types to files that never import it: a global, more of another module, or a declaration file that is a plain script. */
function addsTypes(file: string, text: string): boolean {
  return text.search(ADDED) !== -1 || isPlainScript(file, text)
}

function isPlainScript(file: string, text: string): boolean {
  return /\.d\.[cm]?ts$/.test(file) && !/^\s*(import|export)\b/m.test(text)
}

/** The part of a text that other files get without an import. */
function typesAdded(file: string, text: string): string {
  if (isPlainScript(file, text)) return text
  return [...text.matchAll(ADDED)].map(({ index }) => text.slice(index, endOfBlock(text, index))).join('\n')
}

function endOfBlock(text: string, start: number): number {
  let depth = 0
  for (let at = start; at < text.length; at++) {
    if (text[at] === '{') depth++
    else if (text[at] === '}' && --depth === 0) return at
  }
  return text.length
}

/** The names a finding misses, and every name it quotes where it does not say which one is missing. */
function namesIn(message: string): readonly string[] {
  if (message.startsWith('Cannot find module')) return [...message.matchAll(/\.(\w+)'/g)].map((match) => match[1] ?? '')
  const missing = [...message.matchAll(/(?:Property|Cannot find name|Cannot find namespace|exported member(?: named)?) '([\w$]+)'/g)].map((match) => match[1] ?? '')
  if (missing.length > 0) return missing
  return [...message.matchAll(/'([A-Za-z_$][\w$]*)/g)].map((match) => match[1] ?? '').filter((name) => !BUILT_IN.test(name))
}

/** What to check for a write: the written file with the files beside it, the whole project, or the whole project with a list of its files, which Bun answers more slowly. */
export type Plan = { readonly check: 'alone'; readonly beside: readonly string[] } | { readonly check: 'whole' | 'listed' }

/** A package's adders load hundreds of files that most files never need, so they are left out until a finding names something they add. */
export function planOf(project: Project, file: string): Plan {
  const known = knownOf(project)
  if (known === undefined) return { check: 'listed' }
  const counts = Object.values(known.alone)
  const alone = known.alone[file] ?? (counts.length === 0 ? 0 : median(counts))
  // A new file makes Bun load the whole project again, so it is never cheaper there.
  if (known.files.includes(file) && (known.whole.length === 0 || alone > median(known.whole))) return { check: 'whole' }
  const adders = [...known.adders.filter((adder) => adder !== file && !isPackageFile(adder)), ...(known.needs[file] ?? [])]
  return { check: 'alone', beside: adders.filter((adder) => existsSync(adder)).map((adder) => inCopy(project, adder)) }
}

/** What confirms the findings on a file checked alone, or undefined where they hold. `loaded` is each file that check read. */
export function confirming(project: Project, file: string, messages: readonly string[], loaded: readonly string[]): Plan | undefined {
  const known = knownOf(project)
  if (known?.stamp !== stampOf(project)) return { check: 'listed' }
  if (!known.files.includes(file) && (existsSync(file) || !known.files.some((other) => isAlike(other, file)))) return { check: 'whole' }
  const names = messages.flatMap(namesIn)
  if (names.length === 0) return undefined
  const named = new RegExp(`(?<![\\w$])(${names.map((name) => name.replaceAll('$', '\\$')).join('|')})(?![\\w$])`)
  const read = new Set(loaded)
  const missing = known.adders.filter((adder) => !read.has(adder) && isPackageFile(adder) && existsSync(adder) && named.test(typesAdded(adder, readFileSync(adder, 'utf8'))))
  return missing.length === 0 ? undefined : { check: 'alone', beside: missing }
}

/** Whether a tsconfig.json that includes one file will include a new one: both stand in one folder and end alike, as in .test.ts. */
function isAlike(one: string, other: string): boolean {
  const ending = (file: string): string => basename(file).replace(/^[^.]*/, '')
  return dirname(one) === dirname(other) && ending(one) === ending(other)
}

export function learnNeeds(project: Project, file: string, adders: readonly string[]): void {
  const known = knownOf(project)
  if (known !== undefined) save(project, 'known', { ...known, needs: { ...known.needs, [file]: [...new Set([...(known.needs[file] ?? []), ...adders])] } })
}

export function learnAlone(project: Project, file: string, text: string, loaded: number): void {
  const known = knownOf(project)
  if (known !== undefined) save(project, 'known', { ...withWritten(project, known, file, text), alone: { ...known.alone, [file]: loaded } })
}

/** A text Bun checked just before loads no file, which says nothing of what a write costs. */
export function learnWhole(project: Project, file: string, text: string, loaded: number, isInProject: boolean): void {
  const known = knownOf(project)
  if (known === undefined) return
  const files = isInProject && !known.files.includes(file) ? [...known.files, file] : known.files
  save(project, 'known', { ...withWritten(project, known, file, text), files, whole: loaded === 0 ? known.whole : [...known.whole, loaded].slice(-LOADS_KEPT) })
}

function withWritten(project: Project, known: Known, file: string, text: string): Known {
  const adders = addsTypes(file, text) && !known.adders.includes(file) ? [...known.adders, file] : known.adders
  const stamp = packagesOf(project, file, text).every((name) => known.packages.includes(name)) ? known.stamp : ''
  return { ...known, adders, stamp }
}

export function learnFiles(project: Project, file: string, text: string, listed: readonly string[]): void {
  const known = knownOf(project)
  const before = saved<Read>(project, 'read') ?? {}
  const read: Record<string, readonly [number, boolean]> = {}
  for (const path of listed.map((path) => inProject(project, path))) {
    const modified = path === file ? 0 : modifiedAt(path)
    const last = before[path]
    read[path] = path !== file && last?.[0] === modified ? last : [modified, addsTypes(path, path === file ? text : readFileSync(path, 'utf8'))]
  }
  const paths = Object.keys(read)
  save(project, 'read', read)
  save(project, 'known', {
    stamp: stampOf(project),
    whole: known?.whole ?? [],
    alone: known?.alone ?? {},
    files: paths.filter((path) => !isPackageFile(path)),
    packages: [...new Set([...paths.filter(isPackageFile).map(packageName), ...packagesOf(project, file, text), ...(known?.packages ?? [])])],
    adders: paths.filter((path) => read[path]?.[1] === true),
    needs: known?.needs ?? {},
  })
}

function median(counts: readonly number[]): number {
  return counts.toSorted((a, b) => a - b)[counts.length >> 1] ?? 0
}

function isPackageFile(path: string): boolean {
  return path.includes('/node_modules/')
}

function packageName(path: string): string {
  const [scope = '', name = ''] = (path.split('/node_modules/').at(-1) ?? '').split('/')
  const full = scope.startsWith('@') ? `${scope}/${name}` : scope
  return full.replace(/^@types\/(?:(.+)__)?/, (_, from?: string) => (from === undefined ? '' : `@${from}/`))
}

/** The installed packages a text imports. */
function packagesOf({ base }: Project, file: string, text: string): readonly string[] {
  const names = new Set(importPaths(file, text).filter((path) => !/^[./]/.test(path)).map((path) => packageName(`/node_modules/${path}`)))
  return [...names].filter((name) => {
    for (let folder = dirname(file); ; folder = dirname(folder)) {
      if (existsSync(join(folder, 'node_modules', name))) return true
      if (folder === base || dirname(folder) === folder) return false
    }
  })
}

function inProject({ base, copy }: Project, path: string): string {
  return path.startsWith(`${copy}/`) ? join(base, relative(copy, path)) : path
}

function inCopy({ base, copy }: Project, path: string): string {
  return path.startsWith(`${base}/`) && !isPackageFile(path) ? join(copy, relative(base, path)) : path
}

function stampOf({ base, folder }: Project): string {
  const paths = [...new Set([base, folder])].flatMap((from) => INSTALLED.map((name) => join(from, name)))
  return [...paths, headLog(base)].map(modifiedAt).join(' ')
}

/** Git's log of the commit that is checked out, which moves at each commit, pull, and switch. */
function headLog(base: string): string {
  for (let folder = base; ; folder = dirname(folder)) {
    const git = join(folder, '.git')
    const found = statSync(git, { throwIfNoEntry: false })
    if (found?.isFile() === true) return join(resolve(folder, readFileSync(git, 'utf8').replace('gitdir: ', '').trim()), 'logs', 'HEAD')
    if (found !== undefined || dirname(folder) === folder) return join(git, 'logs', 'HEAD')
  }
}

function modifiedAt(path: string): number {
  return statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0
}

function knownOf(project: Project): Known | undefined {
  return saved<Known>(project, 'known')
}

function saved<T>({ folder }: Project, what: 'known' | 'read'): T | undefined {
  try {
    return JSON.parse(readFileSync(savedKnowledge(folder, what), 'utf8')) as T
  } catch {
    return undefined
  }
}

function save({ folder }: Project, what: 'known' | 'read', value: Known | Read): void {
  const path = savedKnowledge(folder, what)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(value))
}
