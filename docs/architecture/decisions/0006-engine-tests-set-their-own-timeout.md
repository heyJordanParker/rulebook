# Each engine test file that starts `rulebook` or the linters sets `setDefaultTimeout`

Those files call `setDefaultTimeout`, as cmod's tests do.

- A test that took 2.5 s at a load average of 100 ran past Bun's default 5 s at a load average of 180.
- Bun 1.4.4 ignores `bunfig.toml`'s `[test] timeout`, so the timeout lives in each file.

Rejected: `bunfig.toml`'s `[test] timeout`, which Bun 1.4.4 ignores.
