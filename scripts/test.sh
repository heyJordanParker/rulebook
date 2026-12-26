#!/bin/bash
# Type-checks the engine, tests the engine and the mod, and lints and tests the rulebook program, all at once.
# With test files as arguments, runs only those.
# The last line gives the processor seconds of it all, because the clock also counts the other programs on the computer.
cd "$(dirname "$0")/.." || exit 1

suite() {
  bun run --cwd engine check &
  local types=$!
  (cd cli && cargo clippy --quiet --locked --all-targets -- -D warnings && cargo test --quiet --locked) &
  local program=$!

  bun scripts/run-tests.ts
  local result=$?
  wait $types || result=1
  wait $program || result=1
  return $result
}

TIMEFORMAT='The tests worked for %U processor seconds in their programs and %S in the system.'
if [ $# -gt 0 ]; then
  time bun scripts/run-tests.ts "$@"
else
  time suite
fi
