import { expect, test } from 'bun:test'
import { type BoardMessage, type BoardWrite, defineMod, Prompt, providers, Reply, sessions, type SubagentId, ToolCall, ToolResult } from '../node_modules/@cmodjs/core/mod.js'
import { testMod } from '../node_modules/@cmodjs/core/testing.js'
import { rulebook } from '../src/mod.js'
import type { RulebookCheck, RulebookResults, RuleSeverity } from '../types/index.js'

type Tested = ReturnType<typeof testMod>
type Spawn = NonNullable<Tested['fakes']['process']['spawn']>
type Input = Readonly<Record<string, unknown>>
type Answers = Readonly<Record<string, unknown>>

const EM_DASH = String.fromCharCode(0x2014)
const SOCKET = '/tmp/rulebook-501/engine.sock'
const ENVIRONMENT = { CLAUDE_CONFIG_DIR: '/home/.claude/profiles/copywriter', PATH: '/usr/bin:/bin' }
const NOTHING = { failures: [], findings: [] }
const LISTED = {
  '**': { source: String.raw`(?!@)^(?:(?!(?:^|\/)\.{1,2}(?:\/|$))(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$)).)*?))$`, flags: '' },
  '@reply': { source: String.raw`(?=@)^(?:^(?:\@reply)$)$`, flags: '' },
  '**/CLAUDE.md': { source: String.raw`(?!@)^(?:(?:^|\/|(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$)).)*?)\/)CLAUDE\.md)$`, flags: '' },
  'mcp__inbox__*': { source: String.raw`(?!@)^(?:^(?:mcp__inbox__[^/]*?)$)$`, flags: '' },
  '**/*.md': { source: String.raw`(?!@)^(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$))(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$)).)*?)\/)?(?!\.{1,2}(?:\/|$))(?=.)[^/]*?\.md)$`, flags: '' },
}
const EM_DASHES = { id: 'global/block-em-dashes', description: "Don't write em dashes.", severity: 'error' as RuleSeverity, metadata: {}, isEverywhere: true, files: [LISTED['**'], LISTED['@reply']] }
const TRUE_FACTS = { id: 'global/require-true-facts', description: "Don't state a Fact the code contradicts.", severity: 'error' as RuleSeverity, metadata: { mode: 'propose' }, isEverywhere: false, files: [LISTED['**/CLAUDE.md']] }
const MESSAGES = [{ name: '@reply', tools: [] }, { name: '@inbox', tools: [LISTED['mcp__inbox__*']] }]
const LISTING = { root: '/work', sources: ['/home/.config/rulebook/rulebook.config.ts', '/work/rulebook.config.ts', '/home/.config/rulebook/rules'], folders: [{ path: '', rules: [EM_DASHES, TRUE_FACTS] }], messages: MESSAGES, failures: [] as string[] }
const FILES = { '/work/CLAUDE.md': 'A fact.\n', '/work/packages/claude/CLAUDE.md': 'A fact.\n', '/work/notes.md': 'A note.\n' }
const REFUSAL = (first: string) => `Refused. Fix every error, then send it again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > ${first}`

class Failed {
  constructor(readonly text: string) {}
}

function printed(stdout: string, exitCode = 0) {
  return { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
}

function addressed(first: string): Spawn {
  return () => {
    async function* read() {
      yield { stream: 'stdout' as const, text: `${first}\n` }
      await new Promise(() => undefined)
      return { code: 0, signal: null }
    }
    return Object.assign(read(), { result: new Promise(() => undefined) }) as unknown as ReturnType<Spawn>
  }
}

function served(tested: Tested, answers: () => Answers): void {
  tested.fakes.process.spawn = addressed(`unix:${SOCKET}`)
  tested.fakes.process.run = async (command) => printed(Object.entries(ENVIRONMENT).map(([name, value]) => `${name}=${value}\0`).join(''), command.join(' ') === 'env -0' ? 0 : 1)
  tested.fakes.http.fetch = async (url, init) => {
    const question = url.slice('http://localhost/'.length)
    const { input } = JSON.parse(String(init?.body)) as { readonly input: Input }
    const given = answers()[question] ?? { call: NOTHING, text: NOTHING, record: {}, stop: NOTHING }[question]
    const answer = typeof given === 'function' ? (given as (input: Input) => unknown)(input) : given
    if (answer instanceof Failed) return { status: 500, ok: false, headers: {}, text: answer.text }
    return { status: 200, ok: true, headers: {}, text: JSON.stringify(answer) }
  }
}

function holding(...roles: readonly string[]): typeof rulebook {
  return defineMod({
    ...rulebook,
    async setup(mod) {
      Object.defineProperty(sessions.current, 'roles', { value: roles.map((name) => ({ name })) })
      await rulebook.setup(mod)
    },
  })
}

function serving(answers: Answers, options: Parameters<typeof testMod>[1] = {}, mod = rulebook): Tested {
  const tested = testMod(mod, options)
  served(tested, () => answers)
  return tested
}

async function answering(answers: Answers, answer: (check: RulebookCheck) => unknown, checking = rulebook): Promise<Tested> {
  const tested = testMod(defineMod({
    ...checking,
    async setup(mod) {
      await checking.setup(mod)
      sessions.current.onSessionStart(async () => {
        for (const rules of await providers('rulebook/Rules')) rules.beforeCheck(answer, { timeoutMs: 1000 })
      })
    },
  }), { projectRoot: '/work' })
  served(tested, () => answers)
  await tested.startSession({ source: 'startup' })
  await tested.settle()
  return tested
}

function refusing(input: Input) {
  const tool = input.tool_input as { readonly title?: string } | undefined
  const first = String(input.reply ?? tool?.title ?? '').split('\n')[0] ?? ''
  return first.includes(EM_DASH) ? { refuse: REFUSAL(first), ...NOTHING } : NOTHING
}

function asked(tested: Tested, question: string) {
  return tested.calls
    .filter(({ call, args }) => call === 'http.fetch' && String(args[0]) === `http://localhost/${question}`)
    .map(({ args }) => ({ ...(JSON.parse(String((args[1] as { readonly body?: string }).body)) as { readonly input: Input; readonly environment: Input }), socketPath: (args[1] as { readonly socketPath?: string }).socketPath }))
}

function inspections(tested: Tested): number {
  return asked(tested, 'rules').length
}

async function read(tested: Tested, file: string, task?: SubagentId) {
  const callId = `read-${Math.random()}`
  await tested.add({ type: ToolCall, name: 'Read', input: { file_path: file }, callId }, { task })
  return tested.raise.beforeToolResult({ callId, output: 'A fact.\n' }, { task })
}

test('the rules for every file and for messages reach the agent as its session starts, and again after each compaction, from one rules question', async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work' })
  expect(await tested.raise.beforeSessionStart({ source: 'startup' })).toEqual({ note: "- Don't write em dashes." })
  expect(await tested.raise.beforeSessionStart({ source: 'compact' })).toEqual({ note: "- Don't write em dashes." })
  expect(inspections(tested)).toBe(1)
})

test("an agent's write asks the call question of the one rulebook server, over the socket it prints, with the session's environment, and starts no program per call", async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work' })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'y' } })
  expect(asked(tested, 'call')).toEqual(['x', 'y'].map((content) => ({ input: { session_id: 'test-session', cwd: '/work', tool_name: 'Write', tool_input: { file_path: '/work/CLAUDE.md', content }, rules: {}, roles: [] }, environment: ENVIRONMENT, socketPath: SOCKET })))
  expect(tested.calls.filter(({ call }) => call === 'process.spawn').map(({ args }) => (args[0] as { readonly argv: readonly string[] }).argv ?? args[0])).toEqual([['/test/home/.local/share/cmod/programs/cmod', 'program', 'rulebook', '--no-wait', '--', 'rulebook', '__run_server']])
  expect(tested.calls.filter(({ call }) => call === 'process.run').map(({ args }) => args[0])).toEqual([['env', '-0']])
})

test("a hook still gets its rules when the environment read it shares was killed with another hook's call", async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work' })
  let reads = 0
  tested.fakes.process.run = async () => {
    reads += 1
    if (reads === 1) throw new Error('$.process.run(env) aborted')
    return printed(Object.entries(ENVIRONMENT).map(([name, value]) => `${name}=${value}\0`).join(''))
  }
  expect(await tested.raise.beforeSessionStart({ source: 'startup' })).toEqual({ note: "- Don't write em dashes." })
  expect(reads).toBe(2)
})

test('RULEBOOK=0 in the session environment turns every check off, as it turns off the rulebook hook', async () => {
  const tested = serving({ rules: LISTING, call: { refuse: 'Refused.', ...NOTHING } }, { projectRoot: '/work' })
  tested.fakes.process.run = async () => printed('RULEBOOK=0\0PATH=/usr/bin\0')
  expect(await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } })).toBeUndefined()
  expect(asked(tested, 'call')).toEqual([])
})

test('a rule for some files reaches the agent with its first read of a file it covers, once per context', async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work', files: FILES })
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.add({ type: Prompt, text: 'Read the docs' })
  expect(await read(tested, '/work/notes.md')).toBeUndefined()
  expect(await read(tested, '/work/CLAUDE.md')).toEqual({ note: "Rules for CLAUDE.md:\n- Don't state a Fact the code contradicts." })
  expect(await read(tested, '/work/packages/claude/CLAUDE.md')).toBeUndefined()
  await tested.raise.beforeSessionStart({ source: 'compact' })
  expect(await read(tested, '/work/packages/claude/CLAUDE.md')).toEqual({ note: "Rules for packages/claude/CLAUDE.md:\n- Don't state a Fact the code contradicts." })
})

test("a rule that packages/a/rulebook.config.ts turns on reaches the agent with its read of packages/a/x.md, and never with packages/b/x.md, which the root folder's rules cover", async () => {
  const hedging = { id: 'global/block-hedging', description: 'State a claim only once you checked it.', severity: 'warn' as RuleSeverity, metadata: {}, isEverywhere: false, files: [LISTED['**/*.md']] }
  const listing = { ...LISTING, folders: [{ path: '', rules: [EM_DASHES, TRUE_FACTS] }, { path: 'packages/a', rules: [EM_DASHES, TRUE_FACTS, hedging] }] }
  const tested = serving({ rules: listing }, { projectRoot: '/work', files: { '/work/packages/a/x.md': 'A note.\n', '/work/packages/b/x.md': 'A note.\n' } })
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.add({ type: Prompt, text: 'Read the notes' })
  expect(await read(tested, '/work/packages/b/x.md')).toBeUndefined()
  expect(await read(tested, '/work/packages/a/x.md')).toEqual({ note: 'Rules for packages/a/x.md:\n- State a claim only once you checked it.' })
})

test("a session whose project folder was renamed reads the rules of the folder it works in, and one that only works elsewhere keeps its project's", async () => {
  const folders = new Set(['/work/old'])
  const tested = serving({ rules: ({ cwd }: Input) => ({ ...LISTING, root: cwd }) }, { projectRoot: '/work/old', files: { '/work/new/CLAUDE.md': 'A fact.\n' } })
  tested.fakes.fs.exists = async (path: string) => folders.has(path)
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.moveTo('/work/old', '/tmp')
  await tested.add({ type: Prompt, text: 'Read the docs' })
  await tested.raise.beforeToolCall({ name: 'Read', input: { file_path: '/work/old/CLAUDE.md' } })
  expect(asked(tested, 'rules').map(({ input }) => input.cwd)).toEqual(['/work/old'])
  folders.clear()
  await tested.moveTo('/work/old', '/work/new')
  expect(await read(tested, '/work/new/CLAUDE.md')).toEqual({ note: "Rules for CLAUDE.md:\n- Don't state a Fact the code contradicts." })
  expect(asked(tested, 'rules').map(({ input }) => input.cwd)).toEqual(['/work/old', '/work/new'])
})

test('a subagent gets the session-start rules as it starts, and the file rules on its own first read', async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work', files: FILES })
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.add({ type: Prompt, text: 'Map the docs' })
  expect(await read(tested, '/work/CLAUDE.md')).toEqual({ note: "Rules for CLAUDE.md:\n- Don't state a Fact the code contradicts." })
  const task = await tested.startSubagent({ title: 'Map the docs', agentType: 'Explore' })
  expect(await tested.raise.beforePrompt({ text: 'Map the docs' }, { task })).toEqual({ note: "- Don't write em dashes." })
  expect(await read(tested, '/work/CLAUDE.md', task)).toEqual({ note: "Rules for CLAUDE.md:\n- Don't state a Fact the code contradicts." })
  expect(await read(tested, '/work/CLAUDE.md', task)).toBeUndefined()
})

test('the rules load again at the next check after a rulebook config or rule file changes, never at the change itself, so the sessions that sit idle run nothing', async () => {
  const ticks: (() => void)[] = []
  let modifiedAt = 1
  let listing: typeof LISTING = LISTING
  const tested = testMod(rulebook, { projectRoot: '/work' })
  served(tested, () => ({ rules: listing }))
  tested.fakes.clock.every = (_ms: number, tick: () => void) => (ticks.push(tick), { cancel: () => undefined })
  tested.fakes.fs.stat = async () => ({ kind: 'file', isLink: false, mtimeMs: modifiedAt, size: 1 })
  expect(await tested.raise.beforeSessionStart({ source: 'startup' })).toEqual({ note: "- Don't write em dashes." })
  await Bun.sleep(10)
  listing = { ...LISTING, folders: [{ path: '', rules: [EM_DASHES, TRUE_FACTS, { id: 'global/block-hedging', description: 'State a claim only once you checked it.', severity: 'warn' as RuleSeverity, metadata: {}, isEverywhere: true, files: [LISTED['**']] }] }] }
  modifiedAt = 2
  for (const tick of ticks) tick()
  await Bun.sleep(10)
  expect(inspections(tested)).toBe(1)
  expect(await tested.raise.beforeSessionStart({ source: 'compact' })).toEqual({ note: "- Don't write em dashes.\n- State a claim only once you checked it." })
  expect(inspections(tested)).toBe(2)
})

function boardMessage(id: string, channel: string): BoardMessage {
  return { id, channel, text: 'An item.', title: 'An item.', re: null, replyTo: null, thread: id, labels: {}, reactions: {}, by: { actor: 'test-session', principal: 'test-session', profile: null }, noSync: false, createdAt: '2026-12-11T00:00:00.000Z', editedAt: null, deleted: false, attachments: [], links: [], version: 1, revision: 1, author: { kind: 'session', handle: 'test-session', name: 'test-session', avatar: null }, references: [] }
}

async function boarded(answers: Answers, channels: Readonly<Record<string, string>>, mod = rulebook) {
  const thread = async (_as: string | null, id: string) => ({ message: boardMessage(id, channels[id] ?? ''), replies: [], labelChanges: [], statuses: [], cursor: '' })
  const tested = testMod(mod, { projectRoot: '/work', providers: [{ name: 'cmod/Board', mod: 'cmod', program: 'cmod', methods: { thread } }] })
  served(tested, () => answers)
  await tested.start()
  await tested.settle()
  const write = async (payload: BoardWrite) => (await tested.providers[0].ask('Post', payload))[0]
  return { tested, write }
}

test("an agent's Board post, reply, and edit is checked as the message its channel names, an inbox item as @inbox/<thread>.md, and a refusal stops the write", async () => {
  const text = (input: Input) => (String(input.text).includes(EM_DASH) ? { refuse: REFUSAL(String(input.text)), ...NOTHING } : NOTHING)
  const { tested, write } = await boarded({ rules: LISTING, text }, { '6649fe37-12': 'inbox:', '6649fe37-30': 'deploys/web' })
  expect(await write({ session: 'test-session', action: 'post', target: 'inbox:', text: `Ship it ${EM_DASH} today.` })).toEqual({ refuse: REFUSAL(`Ship it ${EM_DASH} today.`) })
  expect(await write({ session: 'test-session', action: 'reply', target: '6649fe37-12', text: 'Shipped.' })).toBeUndefined()
  expect(await write({ session: 'test-session', action: 'edit', target: '6649fe37-30', text: `Deployed ${EM_DASH} green.` })).toEqual({ refuse: REFUSAL(`Deployed ${EM_DASH} green.`) })
  await write({ session: 'test-session', action: 'post', target: 'linear:ENG', text: 'A ticket.' })
  expect(asked(tested, 'text').map(({ input }) => input)).toEqual([
    { cwd: '/work', session_id: 'test-session', name: '@inbox/new.md', text: `Ship it ${EM_DASH} today.`, rules: {}, roles: [] },
    { cwd: '/work', session_id: 'test-session', name: '@inbox/6649fe37-12.md', text: 'Shipped.', rules: {}, roles: [] },
    { cwd: '/work', session_id: 'test-session', name: '@board/deploys/web/6649fe37-30.md', text: `Deployed ${EM_DASH} green.`, rules: {}, roles: [] },
    { cwd: '/work', session_id: 'test-session', name: '@linear/ENG/new.md', text: 'A ticket.', rules: {}, roles: [] },
  ])
})

test("another session's Board write, and every write while RULEBOOK=0, goes through unchecked", async () => {
  const { tested, write } = await boarded({ rules: LISTING, text: { refuse: 'Refused.', ...NOTHING } }, {})
  expect(await write({ session: 'other-session', action: 'post', target: 'inbox:', text: 'x' })).toBeUndefined()
  tested.fakes.process.run = async () => printed('RULEBOOK=0\0PATH=/usr/bin\0')
  expect(await write({ session: 'test-session', action: 'post', target: 'inbox:', text: 'x' })).toBeUndefined()
  expect(asked(tested, 'text')).toEqual([])
})

test('a refusal from rulebook refuses the edit with its text', async () => {
  const refusal = REFUSAL(`Run it ${EM_DASH} now.`)
  const tested = serving({ rules: LISTING, call: { refuse: refusal, ...NOTHING } }, { projectRoot: '/work' })
  expect(await tested.raise.beforeToolCall({ name: 'Edit', input: { file_path: '/work/CLAUDE.md', old_string: 'a', new_string: `Run it ${EM_DASH} now.` } })).toEqual({ refuse: refusal })
})

test("a mod's beforeCheck answer turns a rule off for the one agent's edit it answers, and hears the agent and the rules of the file's folder", async () => {
  const checks: RulebookCheck[] = []
  const tested = await answering({ rules: LISTING }, (check) => (checks.push(check), check.task === undefined ? { rules: { 'global/require-true-facts': 'off' } } : undefined))
  await tested.add({ type: Prompt, text: 'Fix the docs' })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } })
  const task = await tested.startSubagent({ title: 'Fix the docs', agentType: 'Explore' })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } }, { task })
  const rules = [EM_DASHES, TRUE_FACTS].map(({ id, description, severity, metadata }) => ({ id, description, severity, metadata }))
  expect(checks).toEqual([{ path: '/work/CLAUDE.md', session: 'test-session', tool: 'Write', rules }, { path: '/work/CLAUDE.md', session: 'test-session', task, agentType: 'Explore', tool: 'Write', rules }])
  expect(asked(tested, 'call').map(({ input }) => [input.rules, input.agent_id, input.agent_type])).toEqual([[{ 'global/require-true-facts': 'off' }, undefined, undefined], [{}, task, 'Explore']])
})

test('rulebook/Rules lists the rules on in a folder, with their severity and metadata', async () => {
  let listed: unknown
  const tested = testMod(defineMod({
    ...rulebook,
    async setup(mod) {
      await rulebook.setup(mod)
      sessions.current.onSessionStart(async () => {
        const [rules] = await providers('rulebook/Rules')
        listed = await rules?.rules('/work/docs')
      })
    },
  }), { projectRoot: '/work' })
  served(tested, () => ({ rules: LISTING }))
  await tested.startSession({ source: 'startup' })
  await tested.settle()
  expect(listed).toEqual([EM_DASHES, TRUE_FACTS].map(({ id, description, severity, metadata }) => ({ id, description, severity, metadata })))
})

test("a session's roles go with each call, reply, and Board post it makes", async () => {
  const { tested, write } = await boarded({ rules: LISTING }, {}, holding('builder', 'reviewer'))
  await tested.add({ type: Prompt, text: 'Ship it' })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } })
  await write({ session: 'test-session', action: 'post', target: 'inbox:', text: 'Shipped.' })
  await tested.raise.beforeTurnEnd()
  expect(['call', 'text', 'stop'].map((question) => asked(tested, question).map(({ input }) => input.roles))).toEqual([[['builder', 'reviewer']], [['builder', 'reviewer']], [['builder', 'reviewer']]])
})

test('an agent reads only the rules for a role it holds and the rules for everyone, at its start and on a read, and a mod hears the same rules', async () => {
  const forBuilders = { ...EM_DASHES, id: 'app/block-pushes', description: "Don't push to production.", roles: ['builder'] }
  const factsForManagers = { ...TRUE_FACTS, id: 'app/block-edits', description: "Don't edit another project.", roles: ['manager', 'analyst'] }
  const listing = { ...LISTING, folders: [{ path: '', rules: [EM_DASHES, forBuilders, factsForManagers] }] }
  const told = async (...roles: readonly string[]) => {
    const tested = serving({ rules: listing }, { projectRoot: '/work', files: FILES }, holding(...roles))
    const start = await tested.raise.beforeSessionStart({ source: 'startup' })
    await tested.add({ type: Prompt, text: 'Read the docs' })
    return [start, await read(tested, '/work/CLAUDE.md')]
  }
  const facts = { note: "Rules for CLAUDE.md:\n- Don't edit another project." }
  expect(await told()).toEqual([{ note: "- Don't write em dashes." }, undefined])
  expect(await told('builder')).toEqual([{ note: "- Don't write em dashes.\n- Don't push to production." }, undefined])
  expect(await told('analyst')).toEqual([{ note: "- Don't write em dashes." }, facts])
  const checks: RulebookCheck[] = []
  const tested = await answering({ rules: listing }, (check) => void checks.push(check), holding('builder'))
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } })
  expect(checks.map(({ rules }) => rules.map(({ id }) => id))).toEqual([['global/block-em-dashes', 'app/block-pushes']])
})

test('an ask from rulebook asks the person through Claude Code’s permission check, only for the call it was found on', async () => {
  const ask = 'Inbox needs your approval:\n\n  1  ask  global/ask-before-proposing  Ask before filing a proposal.'
  const tested = serving({ rules: LISTING, call: { ask, ...NOTHING } }, { projectRoot: '/work' })
  const input = { title: 'Ship it.' }
  expect(await tested.raise.beforeToolCall({ name: 'mcp__inbox__propose', input, callId: 'toolu_1' })).toBeUndefined()
  expect(await tested.fire('tool.check', { tool: 'mcp__inbox__propose', input, tool_use_id: 'toolu_2' }, { decision: 'allow' })).toMatchObject({ decision: 'allow' })
  expect(await tested.fire('tool.check', { tool: 'mcp__inbox__propose', input, tool_use_id: 'toolu_1' }, { decision: 'allow' })).toMatchObject({ decision: 'ask', reason: ask })
  expect(await tested.fire('tool.check', { tool: 'mcp__inbox__propose', input, tool_use_id: 'toolu_1' }, { decision: 'allow' })).toMatchObject({ decision: 'allow' })
})

test('warnings from rulebook reach the agent beside the edit', async () => {
  const tested = serving({ rules: LISTING, call: { note: 'Edit to CLAUDE.md allowed with warnings:', ...NOTHING } })
  expect(await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } })).toEqual({ note: 'Edit to CLAUDE.md allowed with warnings:' })
})

test('a rule that did not run goes to the Log as a warning with no toast, and the edit goes on with its note', async () => {
  const skipped = 'global/block-domain-words-for-code did not run on CLAUDE.md: it ran past 30 s'
  const note = `Edit to CLAUDE.md allowed, but not every rule checked it:\n\n${skipped}`
  const tested = serving({ rules: LISTING, call: { note, failures: [skipped], findings: [] } })
  expect(await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: 'x' } })).toEqual({ note })
  await tested.settle()
  expect(tested.shown.debug).toContainEqual(expect.stringContaining(skipped))
  expect(tested.shown.toasts.filter(({ type }) => type !== 'success')).toEqual([])
})

test('a check the rulebook server fails shows an error toast with its message, and lets the call through unchecked', async () => {
  const tested = serving({ rules: LISTING, call: new Failed('/work/rulebook.config.ts: "lint" is not a rulebook config key.') })
  expect(await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/CLAUDE.md', content: `Run it ${EM_DASH} now.` } })).toBeUndefined()
  await tested.settle()
  expect(tested.shown.toasts.filter(({ type }) => type === 'error')).toEqual([expect.objectContaining({ description: expect.stringContaining('rulebook call failed: /work/rulebook.config.ts: "lint" is not a rulebook config key.') })])
})

test("a call to a tool a message's tools match is refused before it runs when its text breaks a rule, and no other tool is checked", async () => {
  const tested = serving({ rules: LISTING, call: refusing }, { projectRoot: '/work' })
  const proposal = { title: `Ship it ${EM_DASH} today.`, problems: [{ title: 'Slow checks', solutions: [{ ideas: ['Cache the rules.'] }] }], urgent: true }
  expect(await tested.raise.beforeToolCall({ name: 'mcp__inbox__propose', input: proposal })).toEqual({ refuse: REFUSAL(`Ship it ${EM_DASH} today.`) })
  expect(await tested.raise.beforeToolCall({ name: 'mcp__notes__add', input: { text: `Ship it ${EM_DASH} today.` } })).toBeUndefined()
  expect(await tested.raise.beforeToolCall({ name: 'Read', input: { file_path: '/work/CLAUDE.md' } })).toBeUndefined()
  expect(asked(tested, 'call').map(({ input }) => input.tool_name)).toEqual(['mcp__inbox__propose'])
})

test('a reply that breaks a rule is refused once with the refusal, and the turn ends after its rewrite', async () => {
  const tested = serving({ rules: LISTING, stop: refusing }, { projectRoot: '/work' })
  await tested.add({ type: Prompt, text: 'Ship it' })
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} it works.` })
  expect(await tested.raise.beforeTurnEnd()).toEqual({ refuse: REFUSAL(`Shipped ${EM_DASH} it works.`) })
  await tested.add({ type: Reply, text: 'Shipped. It works.' })
  expect(await tested.raise.beforeTurnEnd()).toBeUndefined()
  expect(asked(tested, 'stop').map(({ input }) => input)).toEqual([
    { cwd: '/work', session_id: 'test-session', rules: {}, roles: [], reply: `Shipped ${EM_DASH} it works.` },
    { cwd: '/work', session_id: 'test-session', rules: {}, roles: [], reply: 'Shipped. It works.' },
  ])
  expect(tested.shown.toasts.filter(({ type }) => type === 'warning')).toEqual([])
})

test('a reply that tool calls follow is still the one checked, and a turn with no reply sends none from the turn before', async () => {
  const tested = serving({ rules: LISTING, stop: refusing }, { projectRoot: '/work' })
  await tested.add({ type: Prompt, text: 'Ship it' })
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} it works.` })
  for (const callId of ['c1', 'c2']) {
    await tested.add({ type: ToolCall, name: 'Bash', input: { command: 'bun test' }, callId })
    await tested.add({ type: ToolResult, callId, output: '1 pass' })
  }
  expect(await tested.raise.beforeTurnEnd()).toEqual({ refuse: REFUSAL(`Shipped ${EM_DASH} it works.`) })
  await tested.endTurn()
  await tested.add({ type: Prompt, text: 'Ship the next one' })
  expect(await tested.raise.beforeTurnEnd()).toBeUndefined()
  expect(asked(tested, 'stop').at(-1)?.input).not.toHaveProperty('reply')
})

test('a rewrite that still breaks a rule ends the turn with its refusal in the Log and no toast, and the next turn can be refused again', async () => {
  const tested = serving({ rules: LISTING, stop: refusing })
  await tested.add({ type: Prompt, text: 'Ship it' })
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} it works.` })
  expect(await tested.raise.beforeTurnEnd()).toHaveProperty('refuse')
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} as asked.` })
  expect(await tested.raise.beforeTurnEnd()).toBeUndefined()
  await tested.settle()
  expect(tested.shown.debug).toContainEqual(expect.stringContaining(`rulebook still refuses this, and the turn ends anyway, because it refused once already.\n\n${REFUSAL(`Shipped ${EM_DASH} as asked.`)}`))
  expect(tested.shown.toasts.filter(({ type }) => type !== 'success')).toEqual([])
  await tested.endTurn()
  await tested.add({ type: Prompt, text: 'Ship the next one' })
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} again.` })
  expect(await tested.raise.beforeTurnEnd()).toHaveProperty('refuse')
})

test('each tool result asks the record question with whether it passed and its output, and a turn whose last edit came after the last passing test is refused at its end', async () => {
  const refusal = 'Finish refused. Fix every error, then send it again.\n\n  4  error  app/require-tests  Run the tests after the last edit.'
  const tested = serving({ rules: LISTING, stop: { refuse: refusal, ...NOTHING } }, { projectRoot: '/work' })
  await tested.start()
  await tested.add({ type: Prompt, text: 'Fix it' })
  await tested.add({ type: ToolCall, name: 'Bash', input: { command: 'bun test' }, callId: 'c1' })
  await tested.add({ type: ToolResult, callId: 'c1', output: '1 fail', isError: true })
  await tested.settle()
  expect(asked(tested, 'record').map(({ input }) => input)).toEqual([{ session_id: 'test-session', cwd: '/work', tool_name: 'Bash', tool_input: { command: 'bun test' }, success: false, output: '1 fail' }])
  await tested.add({ type: Reply, text: 'Fixed.' })
  expect(await tested.raise.beforeTurnEnd()).toEqual({ refuse: refusal })
})

test('/rulebook lists every finding in the Sidebar', async () => {
  const tested = testMod(rulebook)
  const reports = [{ path: 'CLAUDE.md', findings: [{ rule: 'global/block-em-dashes', line: 3, level: 'error', message: 'Split the sentence at the em dash.', isExisting: false }], failures: [] }]
  const failure = '/work/rules/block-x.ts: a rule needs a description.'
  tested.fakes.process.run = async () => printed(JSON.stringify({ reports, failures: [failure] }), 1)
  await tested.type('/rulebook')
  await Bun.sleep(10)
  expect(await tested.shown.view.lines()).toEqual(['1 error, 0 warnings in 1 file', '', failure, '', 'CLAUDE.md', '  3  error  global/block-em-dashes  Split the sentence at the em dash.'])
})

test("another mod reads the results of a /rulebook run, and hears each change after the new state is stored", async () => {
  const heard: RulebookResults[] = []
  const tested = testMod(defineMod({
    ...rulebook,
    async setup(mod) {
      await rulebook.setup(mod)
      sessions.current.onSessionStart(async () => {
        for (const rulebook of await providers('rulebook/Results')) {
          heard.push(await rulebook.results())
          rulebook.onChange(async () => void heard.push(await rulebook.results()))
        }
      })
    },
  }), { projectRoot: '/work' })
  served(tested, () => ({ rules: LISTING }))
  await tested.startSession({ source: 'startup' })
  await tested.settle()
  const reports = [{ path: 'CLAUDE.md', findings: [{ rule: 'global/block-em-dashes', line: 3, level: 'error' as const, message: 'Split the sentence at the em dash.' }], failures: [{ rule: 'global/require-true-facts', reason: 'claude is not signed in.' }] }]
  const failures = ['/work/rules/block-x.ts: a rule needs a description.']
  const ran = async (command: string, checked: ReturnType<typeof printed>) => {
    const run = Promise.withResolvers<ReturnType<typeof printed>>()
    tested.fakes.process.run = () => run.promise
    await tested.type(command)
    await tested.settle()
    run.resolve(checked)
    await tested.settle()
  }
  await ran('/rulebook CLAUDE.md', printed(JSON.stringify({ reports, failures }), 1))
  expect(heard).toEqual([{ status: 'idle' }, { status: 'running', files: ['CLAUDE.md'] }, { status: 'done', reports, failures }])
  heard.length = 0
  await ran('/rulebook', { ...printed('', 2), stderr: 'rulebook.config.ts does not load.\n' })
  expect(heard).toEqual([{ status: 'running', files: [] }, { status: 'failed', error: 'rulebook.config.ts does not load.' }])
})

test('a /rulebook run that ends after a later one started leaves the later one\'s results', async () => {
  const tested = testMod(rulebook)
  const runs = [Promise.withResolvers<ReturnType<typeof printed>>(), Promise.withResolvers<ReturnType<typeof printed>>()]
  let started = 0
  tested.fakes.process.run = () => runs[started++]!.promise
  await tested.type('/rulebook a.md')
  await tested.type('/rulebook b.md')
  await tested.settle()
  runs[1]!.resolve(printed(JSON.stringify({ reports: [{ path: 'b.md', findings: [], failures: [] }], failures: ['the later run'] })))
  await tested.settle()
  runs[0]!.resolve(printed(JSON.stringify({ reports: [], failures: ['the earlier run'] })))
  await tested.settle()
  expect(await tested.shown.view.lines()).toEqual(['0 errors, 0 warnings in 1 file', '', 'the later run'])
})

test('a finished call after a rule changed never waits for the project to be listed again, and a later one shows the changed rule', async () => {
  const ticks: (() => void)[] = []
  const listedAgain = Promise.withResolvers<void>()
  let modifiedAt = 1
  const tested = testMod(rulebook, { projectRoot: '/work', files: FILES })
  served(tested, () => ({ rules: LISTING }))
  tested.fakes.clock.every = (_ms: number, tick: () => void) => (ticks.push(tick), { cancel: () => undefined })
  tested.fakes.fs.stat = async () => ({ kind: 'file', isLink: false, mtimeMs: modifiedAt, size: 1 })
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.settle()
  const answered = tested.fakes.http.fetch!
  served(tested, () => ({ rules: { ...LISTING, folders: [{ path: '', rules: [EM_DASHES, { ...TRUE_FACTS, id: 'global/block-hedging', description: 'State a claim only once you checked it.' }] }] } }))
  const answeredLater = tested.fakes.http.fetch!
  tested.fakes.http.fetch = async (url, init) => {
    if (!url.endsWith('/rules')) return answered(url, init)
    await listedAgain.promise
    return answeredLater(url, init)
  }
  modifiedAt = 2
  for (const tick of ticks) tick()
  await tested.settle()
  expect(await read(tested, '/work/CLAUDE.md')).toEqual({ note: "Rules for CLAUDE.md:\n- Don't state a Fact the code contradicts." })
  expect(inspections(tested)).toBe(2)
  listedAgain.resolve()
  await tested.settle()
  expect(await read(tested, '/work/CLAUDE.md')).toEqual({ note: 'Rules for CLAUDE.md:\n- State a claim only once you checked it.' })
  expect(inspections(tested)).toBe(2)
})

test('a rule that failed to load goes to the Log with no toast when a rules listing names it, and a listing that no longer names it logs nothing', async () => {
  const failure = '/work/rules/block-x.ts: a rule needs a description. The rule app/block-x checks nothing until it loads.'
  const ticks: (() => void)[] = []
  let modifiedAt = 1
  let failures = [failure]
  const tested = testMod(rulebook, { projectRoot: '/work', files: FILES })
  served(tested, () => ({ rules: { ...LISTING, failures } }))
  tested.fakes.clock.every = (_ms: number, tick: () => void) => (ticks.push(tick), { cancel: () => undefined })
  tested.fakes.fs.stat = async () => ({ kind: 'file', isLink: false, mtimeMs: modifiedAt, size: 1 })
  expect(await tested.raise.beforeSessionStart({ source: 'startup' })).toEqual({ note: "- Don't write em dashes." })
  await Bun.sleep(10)
  failures = []
  modifiedAt = 2
  for (const tick of ticks) tick()
  await Bun.sleep(10)
  expect(await read(tested, '/work/notes.md')).toBeUndefined()
  await tested.settle()
  expect(inspections(tested)).toBe(2)
  expect(tested.shown.debug.filter((line) => line.includes(failure))).toHaveLength(1)
  expect(tested.shown.toasts.filter(({ type }) => type !== 'success')).toEqual([])
})

test('a rules listing that failed loads again on the next check, so the message checks go on once rulebook answers', async () => {
  let isBroken = true
  const tested = testMod(rulebook, { projectRoot: '/work' })
  served(tested, () => ({ rules: isBroken ? new Failed('/home/.config/rulebook/rulebook.config.ts: "lint" is not a rulebook config key.') : LISTING, call: { refuse: 'Inbox refused.', ...NOTHING } }))
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.settle()
  isBroken = false
  expect(await tested.raise.beforeToolCall({ name: 'mcp__inbox__propose', input: { title: 'Ship it.' } })).toEqual({ refuse: 'Inbox refused.' })
  expect(inspections(tested)).toBe(2)
})
