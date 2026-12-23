import { extname } from 'node:path'

export type Diagnostic = {
  readonly range: { readonly start: { readonly line: number } }
  readonly severity?: number
  readonly code?: string | number
  readonly message: string
}

export type Server = {
  request(method: string, params: unknown): Promise<unknown>
  asked(method: string): Promise<void>
}

export type Document = {
  readonly server: Server
  readonly uri: string
  open(): Promise<readonly Diagnostic[]>
}

type Message = { readonly id?: number | string; readonly method?: string; readonly params?: unknown; readonly result?: unknown; readonly error?: { readonly message: string } }

type Resident = {
  readonly server: Server
  readonly ready: Promise<unknown>
  readonly ended: Promise<never>
  readonly published: Map<string, { readonly version: number; readonly resolve: (diagnostics: readonly Diagnostic[]) => void }>
  readonly turns: Map<string, Promise<unknown>>
  send(message: object): void
  stop(): void
  lastVersion: number
}

const LANGUAGES: Readonly<Record<string, string>> = {
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascriptreact',
  '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.tsx': 'typescriptreact',
  '.css': 'css', '.json': 'json', '.jsonc': 'jsonc',
}

const RESTART_MS = 500
const REASON_MS = 1000

const residents = new Map<string, Resident>()

export function checkedDocument<T>(command: readonly string[], env: Readonly<Record<string, string>>, folder: string, file: string, text: string, timeout: number, maxStarts: number, check: (document: Document) => Promise<T>): Promise<T> {
  const key = JSON.stringify([command, folder])
  const resident = residents.get(key) ?? started(key, command, env, folder, maxStarts)
  const uri = Bun.pathToFileURL(file).href
  const checked = async (): Promise<T> => {
    let opened = false
    const document: Document = {
      server: resident.server,
      uri,
      open: () => {
        resident.lastVersion += 1
        const version = resident.lastVersion
        const published = Promise.withResolvers<readonly Diagnostic[]>()
        resident.published.set(uri, { version, resolve: published.resolve })
        resident.send({ method: 'textDocument/didOpen', params: { textDocument: { uri, languageId: LANGUAGES[extname(file)] ?? 'plaintext', version, text } } })
        opened = true
        return published.promise
      },
    }
    try {
      await resident.ready
      return await check(document)
    } finally {
      resident.published.delete(uri)
      if (opened) resident.send({ method: 'textDocument/didClose', params: { textDocument: { uri } } })
    }
  }
  const turn = (resident.turns.get(uri) ?? Promise.resolve()).then(checked, checked)
  resident.turns.set(uri, turn.catch(() => undefined))
  return within(Promise.race([turn, resident.ended]), timeout, () => {
    resident.stop()
    residents.delete(key)
  })
}

function started(key: string, command: readonly string[], env: Readonly<Record<string, string>>, folder: string, maxStarts: number): Resident {
  const spawned = () => Bun.spawn([...command], { cwd: folder, env: { ...process.env, ...env }, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' })
  let child = spawned()
  let starts = 1
  let isReady = false
  let isStopped = false
  const answers = new Map<number, PromiseWithResolvers<unknown>>()
  const asks = new Map<string, PromiseWithResolvers<void>>()
  const ask = (method: string): PromiseWithResolvers<void> => asks.get(method) ?? asks.set(method, Promise.withResolvers<void>()).get(method) as PromiseWithResolvers<void>
  let lastId = 0
  const written = async (message: object): Promise<void> => {
    const { stdin } = child
    const body = JSON.stringify({ jsonrpc: '2.0', ...message })
    await stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
    await stdin.flush()
  }
  // A message to a server that has exited is dropped, because `child.exited` starts it again or gives its reason.
  const send = (message: object): void => void written(message).catch(() => undefined)
  const request = (method: string, params: unknown): Promise<unknown> => {
    lastId += 1
    const answer = Promise.withResolvers<unknown>()
    answers.set(lastId, answer)
    send({ id: lastId, method, params })
    return answer.promise
  }
  const ended = Promise.withResolvers<never>()
  ended.promise.catch(() => undefined)
  const initialized = Promise.withResolvers<void>()
  const resident: Resident = {
    server: { request, asked: (method) => ask(method).promise },
    ready: Promise.race([initialized.promise, ended.promise]),
    ended: ended.promise,
    published: new Map(),
    turns: new Map(),
    send,
    stop: () => {
      isStopped = true
      child.kill()
    },
    lastVersion: 0,
  }
  const receive = (message: Message): void => {
    if (message.method !== undefined && message.id !== undefined) {
      const items = (message.params as { items?: readonly unknown[] } | undefined)?.items ?? []
      send({ id: message.id, result: message.method === 'workspace/configuration' ? items.map(() => null) : null })
      ask(message.method).resolve()
    } else if (message.method === 'textDocument/publishDiagnostics') {
      const params = message.params as { uri: string; version?: number; diagnostics: readonly Diagnostic[] }
      const waiting = resident.published.get(params.uri)
      if (waiting !== undefined && waiting.version === params.version) waiting.resolve(params.diagnostics)
    } else if (typeof message.id === 'number') {
      const answer = answers.get(message.id)
      answers.delete(message.id)
      if (message.error === undefined) answer?.resolve(message.result)
      else answer?.reject(new Error(message.error.message))
    }
  }
  const follow = (): void => {
    const begun = performance.now()
    let stderr = ''
    const reason = (async () => {
      for await (const chunk of child.stderr) stderr = `${stderr}${Buffer.from(chunk).toString()}`.slice(-4000)
    })()
    read(child.stdout, receive).catch(ended.reject)
    void request('initialize', { processId: process.pid, rootUri: Bun.pathToFileURL(folder).href, workspaceFolders: [{ uri: Bun.pathToFileURL(folder).href, name: 'rulebook' }], capabilities: { textDocument: { diagnostic: {}, publishDiagnostics: { versionSupport: true } } } }).then(() => {
      isReady = true
      send({ method: 'initialized', params: {} })
      initialized.resolve()
    }, ended.reject)
    void child.exited.then(async (code) => {
      if (!isReady && !isStopped && child.signalCode === null && starts < maxStarts) {
        setTimeout(() => {
          if (isStopped) return
          starts += 1
          child = spawned()
          follow()
        }, RESTART_MS * 2 ** (starts - 1))
        return
      }
      if (residents.get(key) === resident) residents.delete(key)
      // The exit can arrive before the last of stderr, which holds the reason. A server Biome's proxy leaves running keeps stderr open, so the wait has an end.
      if (child.signalCode === null) await within(reason, REASON_MS).catch(() => undefined)
      ended.reject(new Error(child.signalCode === null ? `its server exited ${code} after ${seconds(Math.round(performance.now() - begun))}: ${oneLine(stderr)}` : `its server stopped on ${child.signalCode}`))
    })
  }
  follow()
  residents.set(key, resident)
  return resident
}

async function read(stream: ReadableStream<Uint8Array>, receive: (message: Message) => void): Promise<void> {
  let buffer = Buffer.alloc(0)
  for await (const chunk of stream) {
    buffer = Buffer.concat([buffer, chunk])
    for (;;) {
      const header = buffer.indexOf('\r\n\r\n')
      if (header === -1) break
      const length = Number(/Content-Length: *(\d+)/i.exec(buffer.subarray(0, header).toString())?.[1])
      if (buffer.length < header + 4 + length) break
      receive(JSON.parse(buffer.subarray(header + 4, header + 4 + length).toString()) as Message)
      buffer = buffer.subarray(header + 4 + length)
    }
  }
}

export async function within<T>(work: Promise<T>, timeout: number, late?: () => void): Promise<T> {
  let timer: Timer | undefined
  const ranPast = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      late?.()
      reject(new Error(`it ran past ${seconds(timeout)}`))
    }, timeout)
  })
  try {
    return await Promise.race([work, ranPast])
  } finally {
    clearTimeout(timer)
  }
}

export function seconds(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${ms / 1000} s`
}

export function oneLine(text: string): string {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '').join(' ')
}
