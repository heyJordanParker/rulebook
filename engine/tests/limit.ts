import { setDefaultTimeout } from 'bun:test'

/** Gives each test of the file that calls it the limit scripts/run-tests.ts names, also when `bun test` runs the file alone. */
export function limitTests(): void {
  setDefaultTimeout(Number(process.env.TEST_LIMIT_SECONDS ?? 60) * 1000)
}
