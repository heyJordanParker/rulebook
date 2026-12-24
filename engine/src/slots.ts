import { Database, SQLiteError } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { stateFolder } from './state.ts'

const RETRY_MS = 250
const TURN_RETRY_MS = 10

let lastInLine: Promise<unknown> = Promise.resolve()

export async function withSlot<T>(run: () => Promise<T>): Promise<T> {
  const taking = lastInLine.then(freeSlot)
  lastInLine = taking.catch(() => undefined)
  const slot = await taking
  try {
    return await run()
  } finally {
    slot.close()
  }
}

const turns = new Map<string, Promise<unknown>>()

export function withTurn<T>(file: string, run: () => Promise<T>): Promise<T> {
  const taken = async (): Promise<T> => {
    let slot = takeSlot(file)
    while (slot === undefined) {
      await Bun.sleep(TURN_RETRY_MS)
      slot = takeSlot(file)
    }
    try {
      return await run()
    } finally {
      slot.close()
    }
  }
  const turn = (turns.get(file) ?? Promise.resolve()).then(taken, taken)
  turns.set(file, turn.catch(() => undefined))
  return turn
}

async function freeSlot(): Promise<Database> {
  const folder = join(stateFolder(), 'slots')
  mkdirSync(folder, { recursive: true })
  const count = Math.max(1, availableParallelism() >> 1)
  for (;;) {
    for (let number = 1; number <= count; number += 1) {
      const slot = takeSlot(join(folder, `${number}.sqlite`))
      if (slot !== undefined) return slot
    }
    await Bun.sleep(RETRY_MS)
  }
}

function takeSlot(file: string): Database | undefined {
  const slot = new Database(file)
  try {
    slot.run('BEGIN EXCLUSIVE')
    return slot
  } catch (error) {
    slot.close()
    if (error instanceof SQLiteError && error.code?.startsWith('SQLITE_BUSY')) return undefined
    throw error
  }
}
