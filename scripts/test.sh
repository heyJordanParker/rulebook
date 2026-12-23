#!/bin/sh
# Type-checks the engine, tests the engine and the mod, and lints and tests the rulebook program, all at once.
cd "$(dirname "$0")/.." || exit 1

bun run --cwd engine check &
types=$!
(cd cli && cargo clippy --quiet --locked --all-targets -- -D warnings && cargo test --quiet --locked) &
program=$!

bun test --parallel
result=$?
wait $types || result=1
wait $program || result=1
exit $result
