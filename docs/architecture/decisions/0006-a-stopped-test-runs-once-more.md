# A test stops after 60 seconds, and a stopped test runs once more with 120

`limitTests` in `engine/tests/limit.ts` gives every test one limit of 60 clock seconds, so an agent soon sees a test that waits for what never comes. The clock also counts the other programs on the computer, so the limit stops a correct test too. `scripts/run-tests.ts` runs the tests it stopped once more, at once, with 120 seconds.

- A test that works for 6.2 processor seconds, its server included, took 100 on the clock at a load average of 320. The next slowest took 43, and 21 on a quiet computer.
- A stopped test that then passes in under 60 seconds fails, unless the computer sped up as much, because it waited for something that comes only sometimes. The five slowest tests that passed run beside it and show how much the computer sped up.
- A run in which any test failed for another reason gets no second run.
- Bun 1.5.0 ignores `bunfig.toml`'s `[test] timeout`, and its `--timeout` reaches no run that another program starts, such as `cmod check`. So each test file sets the limit through `useProject`, `useServer`, or `useLinterProject`, or calls `limitTests` itself.

Rejected: a limit a few times above a test's clock time, because each busier computer needs a larger one, and one limit of 10 minutes, because a broken test then keeps an agent waiting that long.
