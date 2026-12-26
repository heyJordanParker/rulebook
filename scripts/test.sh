#!/bin/bash
# Type-checks the engine, tests the engine and the mod, and lints and tests the rulebook program, all at once.
# With test files as arguments, runs only those.
# The last line gives the processor seconds of it all, because the clock also counts the other programs on the computer.
cd "$(dirname "$0")/.." || exit 1

suite() {
  # A new worktree starts from the root checkout's build, because building every crate again works for 42 processor seconds.
  local built
  built="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/cli/.target/debug"
  if [ ! -d cli/.target/debug ] && [ -d "$built" ]; then
    mkdir -p cli/.target && cp -cR "$built" cli/.target/debug
  fi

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
