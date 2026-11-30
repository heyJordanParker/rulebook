import { expect, test } from 'bun:test'
import { defineMod, Prompt, providers, Reply, sessions, ToolCall, ToolResult } from '../node_modules/@cmodjs/core/mod.js'
import { testMod } from '../node_modules/@cmodjs/core/testing.js'
import { rulebook } from '../src/mod.js'
import type { RulebookCheck, RuleSeverity } from '../types/index.js'

type Tested = ReturnType<typeof testMod>
type Ran = { readonly exitCode: number; readonly stdout: string; readonly stderr: string }
type Answer = Ran | Readonly<Record<string, unknown>> | ((input: Readonly<Record<string, unknown>>) => Ran | Readonly<Record<string, unknown>> | undefined) | undefined
type Answers = Readonly<Record<string, Answer>>

const EM_DASH = String.fromCharCode(0x2014)
const LISTED = {
  '**': { source: String.raw`(?!@)^(?:(?!(?:^|\/)\.{1,2}(?:\/|$))(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$)).)*?))$`, flags: '' },
  '@reply': { source: String.raw`(?=@)^(?:^(?:\@reply)$)$`, flags: '' },
  '**/Claude.md': { source: String.raw`(?!@)^(?:(?:^|\/|(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$)).)*?)\/)Claude\.md)$`, flags: '' },
  'mcp__inbox__*': { source: String.raw`(?!@)^(?:^(?:mcp__inbox__[^/]*?)$)$`, flags: '' },
  '**/*.md': { source: String.raw`(?!@)^(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$))(?:(?:(?!(?:^|\/)\.{1,2}(?:\/|$)).)*?)\/)?(?!\.{1,2}(?:\/|$))(?=.)[^/]*?\.md)$`, flags: '' },
}
const EM_DASHES = { id: 'global/block-em-dashes', description: "Don't write em dashes.", severity: 'error' as RuleSeverity, metadata: {}, isEverywhere: true, files: [LISTED['**'], LISTED['@reply']] }
const TRUE_FACTS = { id: 'global/require-true-facts', description: "Don't state a Fact the code contradicts.", severity: 'error' as RuleSeverity, metadata: { mode: 'propose' }, isEverywhere: false, files: [LISTED['**/Claude.md']] }
const MESSAGES = [{ name: '@reply', tools: [] }, { name: '@inbox', tools: [LISTED['mcp__inbox__*']] }]
const LISTING = { root: '/work', sources: ['/home/.config/rulebook/rulebook.config.ts', '/work/rulebook.config.ts', '/home/.config/rulebook/rules'], folders: [{ path: '', rules: [EM_DASHES, TRUE_FACTS] }], messages: MESSAGES, failures: [] as string[] }
const FILES = { '/work/Claude.md': 'A fact.\n', '/work/packages/claude/Claude.md': 'A fact.\n', '/work/notes.md': 'A note.\n' }
const REFUSAL = (first: string) => `Refused. Fix every error, then send it again.\n\n  1  error  global/block-em-dashes  Split the sentence at the em dash.\n     > ${first}`

function printed(stdout: string, exitCode = 0, stderr = ''): Ran & { readonly isStdoutTruncated: false; readonly isStderrTruncated: false } {
  return { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false }
}

function isRan(answer: unknown): answer is Ran {
  return typeof answer === 'object' && answer !== null && 'exitCode' in answer
}

function denied(reason: string) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }
}

function served(tested: Tested, answers: () => Answers): void {
  tested.fakes.process.run = async (command, options) => {
    if (command.join(' ') === 'rulebook inspect rules') {
      const listing = answers().rules
      return isRan(listing) ? printed(listing.stdout, listing.exitCode, listing.stderr) : printed(JSON.stringify(listing))
    }
    if (command[1] !== 'hook') return printed('', 1, `${command.join(' ')} is not faked`)
    const input = JSON.parse(String(options?.stdin ?? '{}')) as Readonly<Record<string, unknown>>
    const answer = answers()[String(command[2])]
    const given = typeof answer === 'function' ? answer(input) : answer
    if (isRan(given)) return printed(given.stdout, given.exitCode, given.stderr)
    return printed(given === undefined ? '' : JSON.stringify(given))
  }
}

function serving(answers: Answers, options: Parameters<typeof testMod>[1] = {}): Tested {
  const tested = testMod(rulebook, options)
  served(tested, () => answers)
  return tested
}

async function answering(answers: Answers, answer: (check: RulebookCheck) => unknown): Promise<Tested> {
  const tested = testMod(defineMod({
    ...rulebook,
    async setup(mod) {
      await rulebook.setup(mod)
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

function refusing(answer: (reason: string) => Readonly<Record<string, unknown>>) {
  return (input: Readonly<Record<string, unknown>>) => {
    const tool = input.tool_input as { readonly title?: string; readonly content?: string } | undefined
    const first = String(input.last_assistant_message ?? tool?.title ?? tool?.content ?? '').split('\n')[0] ?? ''
    return first.includes(EM_DASH) ? answer(REFUSAL(first)) : undefined
  }
}

function asked(tested: Tested, event?: string) {
  return tested.calls
    .filter(({ call, args }) => call === 'process.run' && (args[0] as readonly string[])[1] === 'hook' && (event === undefined || (args[0] as readonly string[])[2] === event))
    .map(({ args }) => ({ argv: args[0] as readonly string[], input: JSON.parse(String((args[1] as { readonly stdin?: string }).stdin)) as Readonly<Record<string, unknown>>, cwd: (args[1] as { readonly cwd?: string }).cwd }))
}

function inspections(tested: Tested): number {
  return tested.calls.filter(({ call, args }) => call === 'process.run' && (args[0] as readonly string[]).join(' ') === 'rulebook inspect rules').length
}

async function read(tested: Tested, file: string, task?: string) {
  const callId = `read-${Math.random()}`
  await tested.add({ type: ToolCall, name: 'Read', input: { file_path: file }, callId }, { task })
  return tested.raise.beforeToolResult({ callId, output: 'A fact.\n' }, { task })
}

test('the rules for every file and for messages reach the agent as its session starts, and again after each compaction, from one rulebook inspect rules run', async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work' })
  expect(await tested.raise.beforeSessionStart({ source: 'startup' })).toEqual({ note: "- Don't write em dashes." })
  expect(await tested.raise.beforeSessionStart({ source: 'compact' })).toEqual({ note: "- Don't write em dashes." })
  expect(inspections(tested)).toBe(1)
})

test("an agent's write runs rulebook hook PreToolUse for Claude Code with the call on stdin, as Claude Code's own hook does, and starts no server", async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work' })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/Claude.md', content: 'x' } })
  expect(asked(tested)).toEqual([{ argv: ['rulebook', 'hook', 'PreToolUse', '--harness', 'claude'], input: { session_id: 'test-session', cwd: '/work', tool_name: 'Write', tool_input: { file_path: '/work/Claude.md', content: 'x' }, rules: {} }, cwd: '/work' }])
  expect(tested.calls.filter(({ call }) => call === 'process.spawn')).toEqual([])
})

test('a rule for some files reaches the agent with its first read of a file it covers, once per context', async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work', files: FILES })
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.add({ type: Prompt, text: 'Read the docs' })
  expect(await read(tested, '/work/notes.md')).toBeUndefined()
  expect(await read(tested, '/work/Claude.md')).toEqual({ note: "Rules for Claude.md:\n- Don't state a Fact the code contradicts." })
  expect(await read(tested, '/work/packages/claude/Claude.md')).toBeUndefined()
  await tested.raise.beforeSessionStart({ source: 'compact' })
  expect(await read(tested, '/work/packages/claude/Claude.md')).toEqual({ note: "Rules for packages/claude/Claude.md:\n- Don't state a Fact the code contradicts." })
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

test('a subagent gets the session-start rules as it starts, and the file rules on its own first read', async () => {
  const tested = serving({ rules: LISTING }, { projectRoot: '/work', files: FILES })
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.add({ type: Prompt, text: 'Map the docs' })
  expect(await read(tested, '/work/Claude.md')).toEqual({ note: "Rules for Claude.md:\n- Don't state a Fact the code contradicts." })
  const task = await tested.startTask({ title: 'Map the docs', agentType: 'Explore' })
  expect(await tested.raise.beforePrompt({ text: 'Map the docs' }, { task })).toEqual({ note: "- Don't write em dashes." })
  expect(await read(tested, '/work/Claude.md', task)).toEqual({ note: "Rules for Claude.md:\n- Don't state a Fact the code contradicts." })
  expect(await read(tested, '/work/Claude.md', task)).toBeUndefined()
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

test('a refusal from rulebook refuses the edit with its text', async () => {
  const refusal = REFUSAL(`Run it ${EM_DASH} now.`)
  const tested = serving({ rules: LISTING, PreToolUse: denied(refusal) }, { projectRoot: '/work' })
  expect(await tested.raise.beforeToolCall({ name: 'Edit', input: { file_path: '/work/Claude.md', old_string: 'a', new_string: `Run it ${EM_DASH} now.` } })).toEqual({ refuse: refusal })
})

test("a mod's beforeCheck answer turns a rule off for the one agent's edit it answers, and hears the agent and the rules of the file's folder", async () => {
  const checks: RulebookCheck[] = []
  const tested = await answering({ rules: LISTING }, (check) => (checks.push(check), check.task === undefined ? { rules: { 'global/require-true-facts': 'off' } } : undefined))
  await tested.add({ type: Prompt, text: 'Fix the docs' })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/Claude.md', content: 'x' } })
  const task = await tested.startTask({ title: 'Fix the docs', agentType: 'Explore' })
  await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/Claude.md', content: 'x' } }, { task })
  const rules = [EM_DASHES, TRUE_FACTS].map(({ id, description, severity, metadata }) => ({ id, description, severity, metadata }))
  expect(checks).toEqual([{ path: '/work/Claude.md', session: 'test-session', tool: 'Write', rules }, { path: '/work/Claude.md', session: 'test-session', task, agentType: 'Explore', tool: 'Write', rules }])
  expect(asked(tested, 'PreToolUse').map(({ input }) => [input.rules, input.agent_id, input.agent_type])).toEqual([[{ 'global/require-true-facts': 'off' }, undefined, undefined], [{}, task, 'Explore']])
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

test('an ask from rulebook asks the person through Claude Code’s permission check, only for the call it was found on', async () => {
  const ask = 'Inbox needs your approval:\n\n  1  ask  global/ask-before-proposing  Ask before filing a proposal.'
  const tested = serving({ rules: LISTING, PreToolUse: { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: ask } } }, { projectRoot: '/work' })
  const input = { title: 'Ship it.' }
  expect(await tested.raise.beforeToolCall({ name: 'mcp__inbox__propose', input, callId: 'toolu_1' })).toBeUndefined()
  expect(await tested.fire('tool.check', { tool: 'mcp__inbox__propose', input, tool_use_id: 'toolu_2' }, { decision: 'allow' })).toMatchObject({ decision: 'allow' })
  expect(await tested.fire('tool.check', { tool: 'mcp__inbox__propose', input, tool_use_id: 'toolu_1' }, { decision: 'allow' })).toMatchObject({ decision: 'ask', reason: ask })
  expect(await tested.fire('tool.check', { tool: 'mcp__inbox__propose', input, tool_use_id: 'toolu_1' }, { decision: 'allow' })).toMatchObject({ decision: 'allow' })
})

test('warnings from rulebook reach the agent beside the edit', async () => {
  const tested = serving({ rules: LISTING, PreToolUse: { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: 'Edit to Claude.md allowed with warnings:' } } })
  expect(await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/Claude.md', content: 'x' } })).toEqual({ note: 'Edit to Claude.md allowed with warnings:' })
})

test('a rule that did not run goes to the Log as a warning with no toast, and the edit goes on with its note', async () => {
  const skipped = 'global/block-domain-words-for-code did not run on Claude.md: it ran past 30 s'
  const note = `Edit to Claude.md allowed, but not every rule checked it:\n\n${skipped}`
  const tested = serving({ rules: LISTING, PreToolUse: { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: note }, systemMessage: skipped } })
  expect(await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/Claude.md', content: 'x' } })).toEqual({ note })
  await tested.settle()
  expect(tested.shown.debug).toContainEqual(expect.stringContaining(skipped))
  expect(tested.shown.toasts.filter(({ type }) => type !== 'success')).toEqual([])
})

test('a rulebook hook that fails shows an error toast with its message, and lets the call through unchecked', async () => {
  const tested = serving({ rules: LISTING, PreToolUse: { exitCode: 1, stdout: '', stderr: 'rulebook did not check this: /work/rulebook.config.ts: "lint" is not a rulebook config key.' } })
  expect(await tested.raise.beforeToolCall({ name: 'Write', input: { file_path: '/work/Claude.md', content: `Run it ${EM_DASH} now.` } })).toBeUndefined()
  await tested.settle()
  expect(tested.shown.toasts.filter(({ type }) => type === 'error')).toEqual([expect.objectContaining({ description: expect.stringContaining('rulebook hook PreToolUse exited 1: rulebook did not check this: /work/rulebook.config.ts: "lint" is not a rulebook config key.') })])
})

test("a call to a tool a message's tools match is refused before it runs when its text breaks a rule, and no other tool is checked", async () => {
  const tested = serving({ rules: LISTING, PreToolUse: refusing(denied) }, { projectRoot: '/work' })
  const proposal = { title: `Ship it ${EM_DASH} today.`, problems: [{ title: 'Slow checks', solutions: [{ ideas: ['Cache the rules.'] }] }], urgent: true }
  expect(await tested.raise.beforeToolCall({ name: 'mcp__inbox__propose', input: proposal })).toEqual({ refuse: REFUSAL(`Ship it ${EM_DASH} today.`) })
  expect(await tested.raise.beforeToolCall({ name: 'mcp__notes__add', input: { text: `Ship it ${EM_DASH} today.` } })).toBeUndefined()
  expect(await tested.raise.beforeToolCall({ name: 'Read', input: { file_path: '/work/Claude.md' } })).toBeUndefined()
  expect(asked(tested).map(({ input }) => input.tool_name)).toEqual(['mcp__inbox__propose'])
})

test('a reply that breaks a rule is refused once with the refusal, and the turn ends after its rewrite', async () => {
  const tested = serving({ rules: LISTING, Stop: refusing((reason) => ({ decision: 'block', reason })) }, { projectRoot: '/work' })
  await tested.add({ type: Prompt, text: 'Ship it' })
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} it works.` })
  expect(await tested.raise.beforeTurnEnd()).toEqual({ refuse: REFUSAL(`Shipped ${EM_DASH} it works.`) })
  await tested.add({ type: Reply, text: 'Shipped. It works.' })
  expect(await tested.raise.beforeTurnEnd()).toBeUndefined()
  expect(asked(tested, 'Stop').map(({ input }) => input)).toEqual([
    { session_id: 'test-session', cwd: '/work', stop_hook_active: false, rules: {}, last_assistant_message: `Shipped ${EM_DASH} it works.` },
    { session_id: 'test-session', cwd: '/work', stop_hook_active: true, rules: {}, last_assistant_message: 'Shipped. It works.' },
  ])
  expect(tested.shown.toasts.filter(({ type }) => type === 'warning')).toEqual([])
})

test('a rewrite that still breaks a rule ends the turn with a warning toast, and the next turn can be refused again', async () => {
  const stop = refusing((reason) => ({ decision: 'block', reason }))
  const tested = serving({ rules: LISTING, Stop: (input) => (input.stop_hook_active === true ? { systemMessage: `rulebook still refuses this.\n\n${REFUSAL(String(input.last_assistant_message))}` } : stop(input)) })
  await tested.add({ type: Prompt, text: 'Ship it' })
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} it works.` })
  expect(await tested.raise.beforeTurnEnd()).toHaveProperty('refuse')
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} as asked.` })
  expect(await tested.raise.beforeTurnEnd()).toBeUndefined()
  expect(tested.shown.toasts.filter(({ type }) => type === 'warning').map(({ message }) => message)).toEqual([`rulebook still refuses this.\n\n${REFUSAL(`Shipped ${EM_DASH} as asked.`)}`])
  await tested.endTurn()
  await tested.add({ type: Prompt, text: 'Ship the next one' })
  await tested.add({ type: Reply, text: `Shipped ${EM_DASH} again.` })
  expect(await tested.raise.beforeTurnEnd()).toHaveProperty('refuse')
})

test('each tool result runs rulebook hook PostToolUse or PostToolUseFailure, and a turn whose last edit came after the last passing test is refused at its end', async () => {
  const refusal = 'Finish refused. Fix every error, then send it again.\n\n  4  error  app/require-tests  Run the tests after the last edit.'
  const tested = serving({ rules: LISTING, Stop: { decision: 'block', reason: refusal } }, { projectRoot: '/work' })
  await tested.start()
  await tested.add({ type: Prompt, text: 'Fix it' })
  await tested.add({ type: ToolCall, name: 'Bash', input: { command: 'bun test' }, callId: 'c1' })
  await tested.add({ type: ToolResult, callId: 'c1', output: '1 fail', isError: true })
  await tested.settle()
  expect(asked(tested, 'PostToolUseFailure').map(({ input }) => input)).toEqual([{ session_id: 'test-session', cwd: '/work', tool_name: 'Bash', tool_input: { command: 'bun test' }, error: '1 fail' }])
  await tested.add({ type: Reply, text: 'Fixed.' })
  expect(await tested.raise.beforeTurnEnd()).toEqual({ refuse: refusal })
})

test('/rulebook lists every finding in the Sidebar', async () => {
  const tested = testMod(rulebook)
  const reports = [{ path: 'Claude.md', findings: [{ rule: 'global/block-em-dashes', line: 3, level: 'error', message: 'Split the sentence at the em dash.', isExisting: false }], failures: [] }]
  const failure = '/work/rules/block-x.ts: a rule needs a description.'
  tested.fakes.process.run = async () => printed(JSON.stringify({ reports, failures: [failure] }), 1)
  await tested.type('/rulebook')
  await Bun.sleep(10)
  expect(await tested.shown.view.lines()).toEqual(['1 error, 0 warnings in 1 file', '', failure, '', 'Claude.md', '  3  error  global/block-em-dashes  Split the sentence at the em dash.'])
})

test('a rule that failed to load shows a warning toast when a rules listing names it, and a listing that no longer names it shows nothing', async () => {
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
  expect(tested.shown.toasts.filter(({ type }) => type !== 'success').map(({ type, message }) => ({ type, message }))).toEqual([{ type: 'warning', message: failure }])
})

test('a rules listing that failed loads again on the next check, so the message checks go on once rulebook answers', async () => {
  let isBroken = true
  const tested = testMod(rulebook, { projectRoot: '/work' })
  served(tested, () => ({ rules: isBroken ? { exitCode: 2, stdout: '', stderr: 'rulebook: /home/.config/rulebook/rulebook.config.ts: "lint" is not a rulebook config key.' } : LISTING, PreToolUse: denied('Inbox refused.') }))
  await tested.raise.beforeSessionStart({ source: 'startup' })
  await tested.settle()
  isBroken = false
  expect(await tested.raise.beforeToolCall({ name: 'mcp__inbox__propose', input: { title: 'Ship it.' } })).toEqual({ refuse: 'Inbox refused.' })
  expect(inspections(tested)).toBe(2)
})
