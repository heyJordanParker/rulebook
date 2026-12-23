import type { RulebookResults } from '../types/index.js'

export type RulebookState = { memory: { run: RulebookResults; shown: Readonly<Record<string, readonly string[]>>; refusedTurn: string | undefined } }

export const initialState: RulebookState = { memory: { run: { status: 'idle' }, shown: {}, refusedTurn: undefined } }
