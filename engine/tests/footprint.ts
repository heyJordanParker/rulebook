import { dlopen, ptr } from 'bun:ffi'
import { expect } from 'bun:test'
import { server } from './project.ts'

export function footprintMegabytes(): number {
  const { symbols } = dlopen('/usr/lib/libproc.dylib', { proc_pid_rusage: { args: ['i32', 'i32', 'ptr'], returns: 'i32' } })
  const usage = new BigUint64Array(12)
  expect(symbols.proc_pid_rusage(server.pid, 0, ptr(usage))).toBe(0)
  return Number(usage[9]) / 1024 ** 2
}
