import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'

const processHome = os.homedir
os.homedir = () => process.env.HOME || processHome()
syncBuiltinESMExports()

type Start = (command: unknown, options?: object) => unknown

function inOwnEnvironment(start: Start): Start {
  return (command, options) => (Array.isArray(command) ? start(command, { env: process.env, ...options }) : start({ env: process.env, ...(command as object) }))
}

Object.assign(Bun, { spawn: inOwnEnvironment(Bun.spawn as Start), spawnSync: inOwnEnvironment(Bun.spawnSync as Start) })
