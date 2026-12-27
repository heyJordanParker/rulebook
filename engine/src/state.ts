import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import type { Reported } from './check.ts'
import { homedir } from 'node:os'
import type { EditAnswer } from './report.ts'

export type EventKind = 'refused' | 'asked' | 'warned' | 'shadow' | 'approved'

export type Checked = { readonly session: string | undefined; readonly subject: string; readonly root: string }

const SESSION_ID = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

export function stateFolder(): string {
  return process.env.RULEBOOK_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'rulebook')
}

export function savedTypes(folder: string): string {
  return join(stateFolder(), 'types', folder, 'tsconfig.tsbuildinfo')
}

export function savedKnowledge(folder: string, what: 'known' | 'read'): string {
  return join(stateFolder(), 'types', folder, `${what}.json`)
}

export function deleteStaleTypes(): void {
  const saved = join(stateFolder(), 'types')
  if (!existsSync(saved)) return
  for (const path of new Bun.Glob('**/{*.tsbuildinfo,known.json,read.json}').scanSync({ cwd: saved, dot: true })) if (!existsSync(join('/', dirname(path)))) rmSync(join(saved, path), { force: true })
}

export function recorded(answer: EditAnswer, checked: Checked): EditAnswer {
  const blocked = answer.refuse ?? answer.ask
  if (blocked !== undefined && takeApproval(checked.subject)) {
    logEvent('approved', checked, ruleIds(answer.findings))
    return { failures: answer.failures, findings: answer.findings, note: `${checked.subject} was allowed once, because a person ran \`rulebook approve\` for it.` }
  }
  const shadowed = answer.findings.filter(({ level }) => level === 'shadow')
  if (shadowed.length > 0) logEvent('shadow', checked, ruleIds(shadowed))
  if (answer.refuse !== undefined) {
    const attempt = refusals(checked.session, answer.refuse) + 1
    logEvent('refused', checked, ruleIds(answer.findings))
    noteRefusal(checked.session, answer.refuse)
    return attempt === 1 ? answer : { ...answer, refuse: `Refused again (attempt ${attempt}) for the same errors. Fix what each error names instead of sending it again.\n\n${answer.refuse}` }
  }
  if (answer.ask !== undefined) logEvent('asked', checked, ruleIds(answer.findings))
  else if (answer.note !== undefined && answer.findings.some(({ level }) => level === 'warning')) logEvent('warned', checked, ruleIds(answer.findings))
  return answer
}

export function approve(subject: string, minutes: number): { readonly subject: string; readonly expires: number } {
  const folder = join(stateFolder(), 'approvals')
  mkdirSync(folder, { recursive: true })
  const approval = { subject, expires: Date.now() + minutes * 60_000 }
  const name = `${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2)}.json`
  writeFileSync(join(folder, `.${name}`), JSON.stringify(approval))
  renameSync(join(folder, `.${name}`), join(folder, name))
  return approval
}

export function events(root: string | undefined): readonly Readonly<Record<string, unknown>>[] {
  return linesOf(join(stateFolder(), 'events.jsonl')).filter((event) => root === undefined || event.root === root)
}

export function recordStep(session: string | undefined, root: string, step: string): void {
  const file = sessionFile('sessions', session)
  if (file === undefined) return
  append(file, { root, step })
}

export function finishText(session: string | undefined, root: string): string {
  const file = sessionFile('sessions', session)
  if (file === undefined) return ''
  return linesOf(file)
    .flatMap((entry) => (entry.root === root && typeof entry.step === 'string' ? [entry.step] : []))
    .join('\n')
}

export function editStep(root: string, file: string): string {
  const path = relative(root, file)
  return `edit ${path.startsWith('..') ? file : path}`
}

function refusals(session: string | undefined, refusal: string): number {
  const file = sessionFile('refusals', session)
  const key = digest(refusal)
  return file === undefined ? 0 : linesOf(file).filter((entry) => entry.refused === key).length
}

function noteRefusal(session: string | undefined, refusal: string): void {
  const file = sessionFile('refusals', session)
  if (file !== undefined) append(file, { refused: digest(refusal) })
}

function digest(text: string): string {
  return new Bun.CryptoHasher('sha256').update(text).digest('hex').slice(0, 16)
}

function takeApproval(subject: string): boolean {
  const folder = join(stateFolder(), 'approvals')
  if (!existsSync(folder)) return false
  for (const name of readdirSync(folder).filter((entry) => entry.endsWith('.json'))) {
    const file = join(folder, name)
    const approval = JSON.parse(readFileSync(file, 'utf8')) as { readonly subject: string; readonly expires: number }
    if (approval.expires < Date.now()) {
      rmSync(file, { force: true })
      continue
    }
    if (approval.subject !== subject) continue
    try {
      rmSync(file)
      return true
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue
      throw error
    }
  }
  return false
}

function logEvent(kind: EventKind, { session, subject, root }: Checked, rules: readonly string[]): void {
  append(join(stateFolder(), 'events.jsonl'), { at: new Date().toISOString(), kind, ...(session === undefined ? {} : { session }), subject, root, rules })
}

function ruleIds(findings: readonly Reported[]): readonly string[] {
  return [...new Set(findings.map(({ rule }) => rule))]
}

function sessionFile(folder: 'sessions' | 'refusals', session: string | undefined): string | undefined {
  return session !== undefined && SESSION_ID.test(session) ? join(stateFolder(), folder, `${session}.jsonl`) : undefined
}

function append(file: string, entry: Readonly<Record<string, unknown>>): void {
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, `${JSON.stringify(entry)}\n`)
}

function linesOf(file: string): readonly Readonly<Record<string, unknown>>[] {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.endsWith('}'))
    .map((line) => JSON.parse(line) as Record<string, unknown>)
}
