import { board, defineMod, fs, http, longestMs, messageOf, process, provide, Reply, sessions, type BoardWrite, type Subscription, type Turn } from '../node_modules/@cmodjs/core/mod.js'
import { program } from '../node_modules/@cmodjs/core/jobs/program.js'
import { slashCommand } from '../node_modules/@cmodjs/core/jobs/slash-command.js'
import { isAbsolute, relative } from '../node_modules/@cmodjs/core/path.js'
import type { ListedRule as PublicRule, RulebookCheck, RulebookReport, RulebookResults, RuleSeverity } from '../types/index.js'
import { resultsView } from './views/results.js'
import { initialState } from './state.js'

type Severities = Readonly<Record<string, RuleSeverity | 'off'>>

type ListedRegExp = { readonly source: string; readonly flags: string }

type Listing = {
  readonly root: string
  readonly sources: readonly string[]
  readonly folders: readonly {
    readonly path: string
    readonly rules: readonly (PublicRule & { readonly isEverywhere: boolean; readonly roles?: readonly string[]; readonly files: readonly ListedRegExp[] })[]
  }[]
  readonly messages: readonly { readonly name: string; readonly tools: readonly ListedRegExp[] }[]
  readonly failures: readonly string[]
}

type ListedRule = Listing['folders'][number]['rules'][number] & { readonly covers: (path: string) => boolean }

type ListedFolder = { readonly path: string; readonly rules: readonly ListedRule[] }

type ListedMessage = Listing['messages'][number] & { readonly isSentBy: (tool: string) => boolean }

type Listed = Omit<Listing, 'folders' | 'messages'> & { readonly folders: readonly ListedFolder[]; readonly messages: readonly ListedMessage[] }

type Answer = { readonly refuse?: string; readonly ask?: string; readonly note?: string; readonly failures: readonly string[] }

export const rulebook = defineMod({
  name: 'rulebook',
  state: initialState,

  setup(mod) {
    const results = mod.views.add(resultsView)
    const server = mod.use(program({ command: ['rulebook', '__run_server'], singleInstance: true }))

    let environment: Promise<Readonly<Record<string, string>>> | undefined
    const environmentNow = (): Promise<Readonly<Record<string, string>>> => {
      const shared = (environment ??= environmentOf())
      return shared.catch(() => {
        if (environment !== shared && environment !== undefined) return environment
        environment = environmentOf()
        return environment
      })
    }
    let address: ReturnType<typeof server.ready> | undefined
    const asked = async <Answered,>(question: string, input: object, signal?: AbortSignal): Promise<Answered> => {
      const body = JSON.stringify({ input, environment: await environmentNow() })
      const sent = async () => {
        address ??= server.ready()
        const { url, socketPath } = await address
        return http.fetch(`${url}/${question}`, { method: 'POST', body, ...(socketPath === undefined ? {} : { socketPath }), ...(signal === undefined ? {} : { signal }) })
      }
      const response = await sent().catch((error: unknown) => {
        if (signal?.aborted === true) throw error
        address = undefined
        return sent()
      })
      if (!response.ok) throw new Error(`rulebook ${question} failed: ${response.text}`)
      return JSON.parse(response.text) as Answered
    }
    const isOff = async (): Promise<boolean> => (await environmentNow()).RULEBOOK === '0'

    let folder: string | undefined
    let listing: Promise<Listed> | undefined
    let loaded: { readonly from: string; readonly listed: Listed } | undefined
    let sources: readonly string[] = []
    let watching: Subscription | undefined
    const watch = (): void => {
      watching?.remove()
      if (sources.length === 0) return
      const subscription = fs.onChange({ path: sources }, () => {
        if (watching !== subscription) return
        watching = undefined
        subscription.remove()
        listing = undefined
      })
      watching = subscription
    }
    const load = (from: string): Promise<Listed> => {
      folder = from
      const loading = asked<Listing>('rules', { cwd: from }).then(listedOf)
      listing = loading
      void loading.then((answer) => {
        loaded = { from, listed: answer }
        sources = answer.sources
        if (answer.failures.length > 0) mod.log(answer.failures.join('\n'), { level: 'warning' })
      }, () => {
        if (listing === loading) listing = undefined
      }).then(watch)
      return loading
    }
    const listedFolder = async (cwd: string = sessions.current.cwd): Promise<string> => {
      const { project } = sessions.current
      return isInside(project, cwd) || (await fs.exists(project)) ? project : cwd
    }
    const latest = (from: string): Promise<Listed> => (listing !== undefined && folder === from ? listing : load(from))
    const listed = async (cwd?: string): Promise<Listed> => latest(await listedFolder(cwd))
    // After a rule changed, the server takes seconds to list a large project again. A finished call goes on with the listing before it, and a later one shows the changed rule.
    const listedSoFar = async (cwd?: string): Promise<Listed> => {
      const from = await listedFolder(cwd)
      const loading = latest(from)
      if (loaded?.from !== from) return loading
      loading.catch(() => undefined)
      return loaded.listed
    }

    const rulesIn = async (path: string, cwd?: string): Promise<readonly PublicRule[]> => {
      const { root, folders } = await listed(cwd)
      return rulesOf(folders, path.startsWith('@') ? path : displayPath(root, path)).map(({ id, description, severity, metadata }) => ({ id, description, severity, metadata }))
    }
    const rulebookRules = provide('rulebook/Rules', { rules: (path: string) => rulesIn(path) })
    const severitiesFor = async (check: Omit<RulebookCheck, 'rules'>, cwd?: string): Promise<Severities> => {
      const rules = await rulesIn(check.path, cwd)
      if (rules.length === 0) return {}
      const answers = await rulebookRules.ask('Check', { ...check, rules })
      return Object.assign({}, ...answers.flatMap((answer) => (isRecord(answer) && isRecord(answer.rules) ? [answer.rules] : [])))
    }

    const show = async (agent: string, files: readonly string[], isNewContext: boolean, cwd?: string): Promise<{ readonly note: string } | undefined> => {
      const { root, folders } = await (isNewContext ? listed(cwd) : listedSoFar(cwd))
      const shown = new Set(isNewContext ? [] : mod.state.memory.shown[agent])
      const told = (path: string, covers: (rule: ListedRule) => boolean): string => {
        const unshown = rulesOf(folders, path).filter((rule) => !shown.has(rule.id) && covers(rule))
        for (const { id } of unshown) shown.add(id)
        return unshown.map(({ description }) => `- ${description}`).join('\n')
      }
      const everywhere = told(displayPath(root, sessions.current.project), ({ isEverywhere }) => isEverywhere)
      const perFile = [...new Set(files)].map((file) => {
        const path = displayPath(root, file)
        const covered = told(path, ({ covers }) => covers(path))
        return covered === '' ? '' : `Rules for ${path}:\n${covered}`
      })
      const note = [everywhere, ...perFile].filter((block) => block !== '').join('\n\n')
      if (note !== '' || isNewContext) mod.state.memory.shown = { ...mod.state.memory.shown, [agent]: [...shown] }
      return note === '' ? undefined : { note }
    }

    const asks = new Map<string, string>()
    const relayed = (answer: Answer | null, callId: string | undefined): { readonly refuse: string } | { readonly note: string } | undefined => {
      if (answer === null) return undefined
      if (answer.failures.length > 0) mod.log(answer.failures.join('\n'), { level: 'warning' })
      if (answer.refuse !== undefined) return { refuse: answer.refuse }
      if (answer.ask !== undefined) {
        if (callId !== undefined) asks.set(callId, answer.ask)
        return undefined
      }
      return answer.note === undefined ? undefined : { note: answer.note }
    }

    sessions.current.agents.beforeSessionStart((start) => show(start.task ?? start.session, [], true))
    sessions.current.agents.beforePrompt({ task: /./ }, (prompt) => show(prompt.task ?? prompt.session, [], false))
    sessions.current.agents.beforeToolResult((result) => {
      asks.delete(result.callId)
      return show(result.task ?? result.session, [...result.files.read, ...result.files.changed], false, result.cwd)
    })
    sessions.current.agents.onToolResult(async (result, { signal }) => {
      if (await isOff()) return
      await asked('record', { ...calledBy(result), tool_name: result.name, tool_input: result.input, success: result.isError !== true, output: outputOf(result.output) }, signal)
    })

    sessions.current.agents.beforeToolCall(
      async (call, { signal }) => {
        if (await isOff()) return undefined
        const path = /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(call.name) ? (editedPath(call.input) ?? sessions.current.project) : (await listed(call.cwd)).messages.find(({ isSentBy }) => isSentBy(call.name))?.name
        if (path === undefined) return undefined
        const rules = await severitiesFor(checkOf(call, path), call.cwd)
        return relayed(await asked<Answer | null>('call', { ...calledBy(call), tool_name: call.name, tool_input: call.input, rules, roles: heldRoles() }, signal), call.callId)
      },
      { timeoutMs: longestMs },
    )

    board.beforePost(async (write, signal) => {
      if (await isOff()) return undefined
      const path = await boardPath(write)
      const rules = await severitiesFor({ path, session: write.session })
      const answer = await asked<Answer>('text', { cwd: sessions.current.cwd, session_id: write.session, name: path, text: write.text, rules, roles: heldRoles() }, signal)
      if (answer.failures.length > 0) mod.log(answer.failures.join('\n'), { level: 'warning' })
      return answer.refuse === undefined ? undefined : { refuse: answer.refuse }
    })

    sessions.current.beforePermissionCheck(({ callId }) => {
      const reason = callId === undefined ? undefined : asks.get(callId)
      if (callId === undefined || reason === undefined) return undefined
      asks.delete(callId)
      return { ask: reason }
    })

    sessions.current.beforeTurnEnd(
      async (turn, { signal }) => {
        if (await isOff()) return undefined
        const reply = await lastReplyOf(turn)
        const session = sessions.current.id
        const rules = { ...(await severitiesFor({ path: '@reply', session })), ...(await severitiesFor({ path: '@finish', session })) }
        const answer = await asked<Answer>('stop', { cwd: sessions.current.cwd, session_id: session, rules, roles: heldRoles(), ...(reply === undefined ? {} : { reply: reply.text }) }, signal)
        if (answer.failures.length > 0) mod.log(answer.failures.join('\n'), { level: 'warning' })
        if (answer.refuse === undefined) return undefined
        if (mod.state.memory.refusedTurn === turn.prompt.id) {
          mod.log(`rulebook still refuses this, and the turn ends anyway, because it refused once already.\n\n${answer.refuse}`, { level: 'warning' })
          return undefined
        }
        mod.state.memory.refusedTurn = turn.prompt.id
        return { refuse: answer.refuse }
      },
      { timeoutMs: longestMs },
    )

    const rulebookResults = provide('rulebook/Results', { results: () => mod.state.memory.run })
    const keep = (run: RulebookResults): void => {
      mod.state.memory.run = run
      rulebookResults.tell('Change', {})
    }
    let lastRun = 0
    mod.use(
      slashCommand({
        name: 'rulebook',
        description: 'Check every Prompt in this project, or the files named, with every rulebook rule',
        argumentHint: '[files]',
        reply: async ({ positionals }) => {
          keep({ status: 'running', files: positionals })
          const thisRun = ++lastRun
          void checkProject(positionals).then((ended) => {
            if (thisRun === lastRun) keep(ended)
          })
          await results.open()
          return undefined
        },
      }),
    )
  },
})

// cmod answers the session's last messages from memory, and reads a whole turn from the stored record.
async function lastReplyOf(turn: Turn): Promise<Reply | undefined> {
  const newest = (await sessions.current.messages({ last: 2 })).filter((message) => message.turn === turn.prompt.id)
  return newest.findLast((message) => message.type === Reply) ?? (await turn.messages()).findLast((message) => message.type === Reply)
}

async function environmentOf(): Promise<Readonly<Record<string, string>>> {
  const printed = await process.run(['env', '-0'])
  if (printed.exitCode !== 0) throw new Error(`env -0 exited ${printed.exitCode}: ${printed.stderr.trim()}`)
  return Object.fromEntries(printed.stdout.split('\0').filter((line) => line.includes('=')).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
}

async function boardPath(write: BoardWrite): Promise<string> {
  const { channel, thread } = write.action === 'post' ? { channel: write.target, thread: 'new' } : (await board.thread(write.target)).message
  const at = channel.indexOf(':')
  const folder = at === -1 ? ['board', channel] : [channel.slice(0, at), channel.slice(at + 1)]
  return `@${[...folder, thread].join('/').split('/').filter((part) => part !== '').join('/')}.md`
}

function outputOf(output: unknown): string {
  if (typeof output === 'string') return output
  if (!isRecord(output)) return ''
  return [output.stdout, output.stderr, output.output].filter((part): part is string => typeof part === 'string').join('\n')
}

async function checkProject(files: readonly string[]): Promise<RulebookResults> {
  try {
    const checked = await process.run(['rulebook', 'check', '--reporter=json', ...files], { cwd: sessions.current.cwd, timeoutMs: longestMs })
    if (checked.exitCode > 1) throw new Error(checked.stderr.trim())
    const { reports, failures } = JSON.parse(checked.stdout) as { readonly reports: readonly RulebookReport[]; readonly failures: readonly string[] }
    return { status: 'done', reports, failures }
  } catch (error) {
    return { status: 'failed', error: messageOf(error) }
  }
}

function listedOf({ root, sources, folders, messages, failures }: Listing): Listed {
  return {
    root,
    sources,
    failures,
    folders: [...folders].sort((a, b) => b.path.length - a.path.length).map(({ path, rules }) => ({ path, rules: rules.map((rule) => ({ ...rule, covers: anyOf(rule.files) })) })),
    messages: messages.map((message) => ({ ...message, isSentBy: anyOf(message.tools) })),
  }
}

function calledBy(call: { readonly session: string; readonly cwd: string; readonly agentType?: string; readonly task?: string }): { readonly cwd: string } & Readonly<Record<string, string>> {
  return { session_id: call.session, cwd: call.cwd, ...(call.agentType === undefined ? {} : { agent_type: call.agentType }), ...(call.task === undefined ? {} : { agent_id: call.task }) }
}

function checkOf(call: { readonly name: string; readonly session: string; readonly agentType?: string; readonly task?: string }, path: string): Omit<RulebookCheck, 'rules'> {
  return { path, session: call.session, ...(call.task === undefined ? {} : { task: call.task }), ...(call.agentType === undefined ? {} : { agentType: call.agentType }), tool: call.name }
}

function editedPath(input: Readonly<Record<string, unknown>>): string | undefined {
  const path = input.file_path ?? input.notebook_path
  return typeof path === 'string' ? path : undefined
}

function folderOf<Folder extends { readonly path: string }>(folders: readonly Folder[], path: string): Folder | undefined {
  return folders.find((each) => each.path === '' || path === each.path || path.startsWith(`${each.path}/`))
}

function rulesOf(folders: readonly ListedFolder[], path: string): readonly ListedRule[] {
  const held = heldRoles()
  return (folderOf(folders, path)?.rules ?? []).filter(({ roles }) => roles === undefined || roles.some((role) => held.includes(role)))
}

function heldRoles(): readonly string[] {
  return sessions.current.roles.map(({ name }) => name)
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function anyOf(listed: readonly ListedRegExp[]): (text: string) => boolean {
  const regExps = listed.map(({ source, flags }) => new RegExp(source, flags))
  return (text) => regExps.some((regExp) => regExp.test(text))
}

function displayPath(root: string, file: string): string {
  return isInside(root, file) ? relative(root, file) : file
}

function isInside(folder: string, path: string): boolean {
  const below = relative(folder, path)
  return !below.startsWith('..') && !isAbsolute(below)
}
