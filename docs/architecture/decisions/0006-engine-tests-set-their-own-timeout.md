# Each engine test file that starts `rulebook` or the linters stops a test only when it hangs, after 10 minutes

Those files call `setDefaultTimeout(600_000)`. The number is no measure of speed. `bun run test` prints the suite's processor seconds for that.

- A test that worked for 3.6 processor seconds ran 112 clock seconds alone and failed at its limit of 120 in the full suite, because the clock also counts the other programs on the computer.
- Bun 1.5.0 ignores `bunfig.toml`'s `[test] timeout`, and `setDefaultTimeout` in a preload reached only some files of a run in one process, so the limit stands in each file.

Rejected: a limit a few times above a test's clock time, because each busier computer needs a larger one.
