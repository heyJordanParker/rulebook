import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { parseShell } from '@cmodjs/core/shell.js'
import type { LinterName } from './api.ts'
import { displayPath } from './check.ts'
import { importedFile } from './claude-md.ts'
import { COMMAND, type Settings } from './config.ts'
import { LINTERS } from './linters.ts'
import type { CheckedFile, Finding, StaticRule } from './rules.ts'

const BUILT_IN = { source: 'rulebook', kind: 'static', message: undefined, fix: undefined, level: 'off', runs: 'always', failurePolicy: 'ignore', files: undefined, metadata: {} } as const

const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'build', 'target', 'out', 'coverage', 'vendor', '.git'])
const ILLUSTRATION = /\b(?:e\.g\.|for example|such as|like|create|creates|new|add|if present|removed|deleted|renamed|upstream|placeholder)\b/i

export function importsRule(settings: Settings): StaticRule {
  return {
    ...BUILT_IN,
    id: 'rulebook/imports',
    description: 'Import only files that exist.',
    check: (_, doc) => (doc === undefined ? [] : doc.imports.flatMap(({ path, line }) => {
      const target = importedFile(doc.file, path)
      if (target === undefined || statSync(target, { throwIfNoEntry: false })?.isFile() === true) return []
      return [{ line, message: `The import names ${displayPath(settings, target)}, which is not a file. Fix the path or remove the import.` }]
    })),
  }
}

const SUPPRESSIONS: Readonly<Record<LinterName, RegExp>> = {
  mago: /(?:\/\/|#|\*)\s*@mago-(?:expect|ignore)\b/,
  oxlint: /(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable\b/,
  biome: /(?:\/\/|\/\*)\s*biome-ignore(?:-all|-start)?(?![\w-])/,
  stylelint: /(?:\/\/|\/\*)\s*stylelint-disable\b/,
  ruff: /#\s*(?:(?:ruff|flake8):\s*)?noqa\b|#\s*ruff:\s*(?:ignore|disable|file-ignore)\[/i,
  selene: /--#?\s*selene:\s*allow\(/,
  shellcheck: /#\s*shellcheck\s.*\bdisable=/,
  pint: /(?:\/\/|\*)\s*@php-cs-fixer-ignore\b/,
  sharp: /(?:\/\/|#|\*)\s*@mago-(?:expect|ignore)\b/,
  bun: /(?:\/\/|\/\*)\s*(?:(?:oxlint|eslint)-disable\b|@ts-(?:expect-error|ignore|nocheck)\b|prettier-ignore\b)/,
  tsc: /(?:\/\/|\/\*)\s*@ts-(?:expect-error|ignore|nocheck)\b/,
}

export const noSuppressionsRule: StaticRule = {
  ...BUILT_IN,
  id: 'rulebook/no-suppressions',
  description: 'Fix the code instead of suppressing the rule.',
  files: [`**/*.{${[...new Set(Object.values(LINTERS).flatMap(({ extensions }) => extensions.map((extension) => extension.slice(1))))].join(',')}}`, '**/!(*.*)'],
  check: ({ lines }) => lines.flatMap((text, index) => {
    const linter = Object.entries(SUPPRESSIONS).find(([, suppression]) => suppression.test(text))?.[0]
    return linter === undefined ? [] : [{ line: index + 1, message: `This comment suppresses ${linter}. Fix the code ${linter} flags, and remove the comment.` }]
  }),
}

const TYPE_CHECKERS: readonly LinterName[] = ['bun', 'tsc']

export function defineBeforeUseRule(settings: Settings): StaticRule {
  return {
    ...BUILT_IN,
    id: 'rulebook/define-before-use',
    description: 'Write what code uses before the code that uses it: first the import, the declaration, the export, or the new file, then the edit that uses it.',
    files: settings.linters.some((linter) => TYPE_CHECKERS.includes(linter)) ? [`**/*.{${LINTERS.tsc.extensions.map((extension) => extension.slice(1)).join(',')}}`] : [],
    check: () => [],
  }
}

export const noSelfApprovalRule: StaticRule = {
  ...BUILT_IN,
  id: 'rulebook/no-self-approval',
  description: 'After a refusal, finish the task in a way every rule allows, even one that changes what was asked, and say what changed. Only when the rule refuses something it was never meant to catch, leave that part undone instead of rewording it. Report the rule to its owner with the refused call, and finish that part once it is fixed. Only a person approves the refused call.',
  message: 'Only a person runs rulebook approve. Fix what the refusal names instead.',
  files: [COMMAND],
  check: ({ text }) =>
    parseShell(text).commands.some(({ argv }) => (argv[0]?.endsWith('rulebook') ?? false) && argv[1] === 'approve') ? [{ line: 1, isWhole: true }] : [],
}

export const brokenLinksRule: StaticRule = {
  ...BUILT_IN,
  id: 'rulebook/broken-links',
  description: 'Link only files that exist.',
  check: (file) => proseLines(file).flatMap(({ text, line }) =>
    [...text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].flatMap((match) => {
      const target = linkTarget(match[1] ?? '')
      if (target === undefined) return []
      const found = target.startsWith('~/') ? join(homedir(), target.slice(2)) : resolve(folderOf(file), target)
      return existsSync(found) ? [] : [{ line, message: `The link names ${target}, which does not exist. Fix the path or remove the link.` }]
    }),
  ),
}

export const staleReferencesRule: StaticRule = {
  ...BUILT_IN,
  id: 'rulebook/stale-references',
  description: 'Name only files, scripts, and make targets that exist.',
  check: (file) => {
    if (describesAnyProject(file)) return []
    const targets = makeTargets(file.root)
    return proseLines(file).flatMap(({ text, line }): readonly Finding[] => {
      if (ILLUSTRATION.test(text)) return []
      const spans = [...text.matchAll(/`([^`\n]+)`/g)].map((match) => (match[1] ?? '').trim())
      const bases = [...basesOf(file), ...namedFolders(file, spans)]
      return spans.flatMap((span): readonly Finding[] => {
        const missing = missingPath(bases, span) ?? missingScript(span, bases) ?? missingTarget(span, targets)
        return missing === undefined ? [] : [{ line, message: missing }]
      })
    })
  },
}

const LOCKFILES: readonly { readonly tools: readonly string[]; readonly locks: Readonly<Record<string, readonly string[]>> }[] = [
  { tools: ['npm', 'npx', 'pnpm', 'yarn', 'bun', 'bunx'], locks: { npm: ['package-lock.json', 'npm-shrinkwrap.json'], pnpm: ['pnpm-lock.yaml'], yarn: ['yarn.lock'], bun: ['bun.lock', 'bun.lockb'] } },
  { tools: ['uv', 'poetry', 'pipenv'], locks: { uv: ['uv.lock'], poetry: ['poetry.lock'], pipenv: ['Pipfile.lock'] } },
]

const ALIASES: Readonly<Record<string, string>> = { npx: 'npm', bunx: 'bun' }

export const toolchainContradictionsRule: StaticRule = {
  ...BUILT_IN,
  id: 'rulebook/toolchain-contradictions',
  description: "Name the package manager this project's lockfile names.",
  check: (file) => {
    const used = LOCKFILES.map(({ tools, locks }) => ({ tools, owners: Object.entries(locks).filter(([, names]) => names.some((name) => existsSync(join(file.root, name)))).map(([owner]) => owner) }))
    return proseLines(file).flatMap(({ text, line }): readonly Finding[] =>
      [...text.matchAll(/`([^`\n]+)`/g)].flatMap((match): readonly Finding[] => {
        const program = parseShell(match[1] ?? '').commands[0]?.argv[0]
        const domain = used.find(({ tools }) => program !== undefined && tools.includes(program))
        if (program === undefined || domain === undefined || domain.owners.length !== 1) return []
        const tool = ALIASES[program] ?? program
        const [owner = ''] = domain.owners
        return tool === owner ? [] : [{ line, message: `This line runs ${program}, and this project's lockfile belongs to ${owner}. Run ${owner} instead.` }]
      }),
    )
  },
}

function proseLines(file: CheckedFile): readonly { readonly text: string; readonly line: number }[] {
  let fence: string | undefined
  return file.lines.flatMap((text, index) => {
    const opening = /^\s{0,3}(`{3,}|~{3,})/.exec(text)?.[1]
    if (fence !== undefined) {
      if (opening !== undefined && opening[0] === fence[0] && opening.length >= fence.length) fence = undefined
      return []
    }
    if (opening !== undefined) {
      fence = opening
      return []
    }
    return [{ text, line: index + 1 }]
  })
}

function folderOf(file: CheckedFile): string {
  return dirname(isAbsolute(file.path) ? file.path : resolve(file.root, file.path))
}

function linkTarget(written: string): string | undefined {
  const target = (written.split('#')[0]?.split('?')[0] ?? '').replaceAll('%20', ' ')
  if (target === '' || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/') || /[<>{}$*]/.test(target)) return undefined
  return target
}

function describesAnyProject(file: CheckedFile): boolean {
  return file.path.startsWith('@') || file.path.split('/').some((part) => part === 'skills' || part === 'agents' || part === 'commands')
}

function namedFolders(file: CheckedFile, spans: readonly string[]): readonly string[] {
  return spans.flatMap((span) => {
    if (!/^[\w.@~/-]+$/.test(span) || span.startsWith('/') || span.startsWith('~')) return []
    const found = basesOf(file).map((base) => join(base, span)).find((path) => existsSync(path))
    if (found === undefined) return []
    return [statSync(found).isDirectory() ? found : dirname(found)]
  })
}

function missingPath(bases: readonly string[], span: string): string | undefined {
  if (!/^[\w.@~/-]+$/.test(span) || !span.includes('/') || span.startsWith('/') || span.startsWith('~') || span.includes('://') || span.includes('...')) return undefined
  if (!/\.[A-Za-z0-9]+$/.test(span) && !span.endsWith('/')) return undefined
  const parts = span.replace(/\/$/, '').split('/')
  if (parts.some((part) => SKIPPED_FOLDERS.has(part))) return undefined
  if (bases.some((base) => existsSync(join(base, span)))) return undefined
  const anchored = bases.some((base) => existsSync(join(base, parts[0] ?? '')) && statSync(join(base, parts[0] ?? '')).isDirectory())
  return anchored ? `\`${span}\` does not exist. Fix the name, or remove the reference.` : undefined
}

function basesOf(file: CheckedFile): readonly string[] {
  const bases: string[] = []
  for (let folder = folderOf(file); ; folder = dirname(folder)) {
    bases.push(folder)
    if (relative(file.root, folder) === '' || dirname(folder) === folder || relative(file.root, folder).startsWith('..')) break
  }
  return bases
}

function scriptsIn(folder: string): ReadonlySet<string> | undefined {
  const manifest = join(folder, 'package.json')
  if (!existsSync(manifest)) return undefined
  const scripts: unknown = (JSON.parse(readFileSync(manifest, 'utf8')) as { scripts?: unknown }).scripts
  return new Set(typeof scripts === 'object' && scripts !== null ? Object.keys(scripts) : [])
}

function missingScript(span: string, bases: readonly string[]): string | undefined {
  const named = /^(?:npm|pnpm|yarn|bun) run ([\w:.-]+)$/.exec(span)?.[1]
  if (named === undefined) return undefined
  const manifests = bases.map(scriptsIn).filter((scripts) => scripts !== undefined)
  if (manifests.length === 0 || manifests.some((scripts) => scripts.has(named))) return undefined
  return `\`${span}\` runs the script ${named}, which package.json does not hold.`
}

function makeTargets(root: string): ReadonlySet<string> | undefined {
  const makefile = join(root, 'Makefile')
  if (!existsSync(makefile)) return undefined
  const text = readFileSync(makefile, 'utf8')
  if (/^\s*-?include\b/m.test(text) || /^[^\s#:]*%[^:]*:/m.test(text)) return undefined
  return new Set([...text.matchAll(/^([A-Za-z0-9_.-]+)\s*:(?!=)/gm)].map((match) => match[1] ?? ''))
}

function missingTarget(span: string, targets: ReadonlySet<string> | undefined): string | undefined {
  const named = /^make ([A-Za-z0-9_.-]+)$/.exec(span)?.[1]
  if (named === undefined || targets === undefined || targets.has(named)) return undefined
  return `\`${span}\` runs the make target ${named}, which the Makefile does not hold.`
}

const INSTRUCTION_FILES = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', 'GEMINI.md']
const MIN_PARAGRAPH_CHARACTERS = 60
const MIN_PARAGRAPH_WORDS = 10

export const duplicateInstructionsRule: StaticRule = {
  ...BUILT_IN,
  id: 'rulebook/duplicate-instructions',
  description: "Don't repeat a paragraph in a Prompt, or from a CLAUDE.md, AGENTS.md, or GEMINI.md above it.",
  check: (file) => {
    const own = paragraphsOf(proseLines(file))
    const seen = new Map<string, number>()
    const findings: Finding[] = []
    for (const { text, line } of own) {
      const first = seen.get(text)
      if (first === undefined) seen.set(text, line)
      else findings.push({ line, message: `This paragraph repeats line ${first}. Keep one of them.` })
    }
    for (const other of loadedAbove(file)) {
      const theirs = new Map(paragraphsOf(proseLines({ ...file, path: other, lines: readFileSync(other, 'utf8').split('\n') })).map(({ text, line }) => [text, line]))
      for (const { text, line } of own) {
        const at = theirs.get(text)
        if (at !== undefined) findings.push({ line, message: `This paragraph repeats ${relative(file.root, other) || other}:${at}, which every agent here already reads. Keep one of them.` })
      }
    }
    return findings
  },
}

const ABSOLUTE = /\b(?:never|always|must|do not|don't|required)\b/i

export const uncheckedClaimsRule: StaticRule = {
  ...BUILT_IN,
  id: 'rulebook/unchecked-claims',
  description: 'Back each absolute instruction with a rule.',
  message: 'This line states an absolute that only the agent reading it enforces. Write a rulebook rule that checks it, or say it as advice.',
  check: (file) => proseLines(file).flatMap(({ text, line }) => {
    const prose = text.replace(/`[^`]*`/g, '').replace(/"[^"]*"|“[^”]*”/g, '')
    return ABSOLUTE.test(prose) && !/^\s*(?:#|<!--|\||>)/.test(text) ? [{ line }] : []
  }),
}

function paragraphsOf(lines: readonly { readonly text: string; readonly line: number }[]): readonly { readonly text: string; readonly line: number }[] {
  const paragraphs: { text: string; line: number }[] = []
  let current: string[] = []
  let start = 0
  let previous = -1
  const flush = (): void => {
    const text = current.join(' ').split(/\s+/).filter((word) => word !== '').join(' ')
    if (text.length >= MIN_PARAGRAPH_CHARACTERS && text.split(' ').length >= MIN_PARAGRAPH_WORDS) paragraphs.push({ text, line: start })
    current = []
  }
  for (const { text, line } of lines) {
    if (text.trim() === '' || /^\s*#/.test(text) || line !== previous + 1) flush()
    if (text.trim() !== '' && !/^\s*#/.test(text)) {
      if (current.length === 0) start = line
      current.push(text)
    }
    previous = line
  }
  flush()
  return paragraphs
}

function loadedAbove(file: CheckedFile): readonly string[] {
  if (file.path.startsWith('@')) return []
  const own = realpathOf(isAbsolute(file.path) ? file.path : resolve(file.root, file.path))
  const found = basesOf(file).flatMap((folder) => INSTRUCTION_FILES.map((name) => join(folder, name))).filter((candidate) => existsSync(candidate)).map(realpathOf)
  return [...new Set(found)].filter((candidate) => candidate !== own)
}

function realpathOf(path: string): string {
  return existsSync(path) ? realpathSync.native(path) : path
}
