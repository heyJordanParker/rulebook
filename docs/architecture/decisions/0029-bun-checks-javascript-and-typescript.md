# Bun checks JavaScript and TypeScript

rulebook checks JavaScript and TypeScript with the checker of its own Bun, started for each write, because one checker for a language reports a mistake once and leaves no process running (Decision 0009). It saves its results between checks, so a write checks the whole project's types without loading it all again.

Bun checks no types while one file of the project does not parse. rulebook then names the files that do parse to a second start of Bun, so one broken file hides no error of another. Such a write waits about a second longer.

Each kind of mistake has one owner in each language. A project's own bans are its rules, never a second linter's plugins. So `biome`, `oxlint`, and `tsc` leave rulebook once the projects that list them use `bun`, and Decisions 0003 and 0027 hold only until then.

The checker's version comes with rulebook. The changelog names each new version.

Rejected: Biome, oxlint, and `tsc` side by side, which overlap; TypeScript kept loaded, which holds gigabytes; and a type check of only the file and its imports, which showed errors the project does not have in 9 of 889 files.
