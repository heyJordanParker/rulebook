# The mod asks a resident server instead of starting `rulebook hook` per call

`src/mod.tsx` asks `rulebook __run_server`, which cmod runs as a `singleInstance` `program` job, over its socket.

- Starting `rulebook hook` for each tool call cost 4 ms of CPU per call.
- The server keeps one worker per project root and `ENVIRONMENT` values, so a warm worker answers each question.

Rejected: starting `rulebook hook` per call, which pays the start-up cost on every tool call.
