# Checks after the session's folder is renamed or removed

## Problem

An agent goes on working after its worktree was renamed or removed, and rulebook no longer covers it. Jordan reads the unchecked result.

This happened in one session, titled PHP# laws lane builder. Its worktree `2703` was renamed to `laws` at #time:2026-12-22T17:36Z while it worked, and the last failure cmod logged there is for the old name. cmod counts 397 failures from #time:2026-12-22T11:57Z to #time:2026-12-23T06:14Z, but keeps only the last one's text, so how many came from the rename is unknown. How often other sessions lose their folder is unknown. The need has no end date, because worktrees are renamed and removed for good.

There are two causes:

1. **The mod asks for the rules of a folder that is gone.** It lists the rules of `sessions.current.project`. A trial renamed the worktree of a running session: Claude Code kept the old name there for good, while each later tool call named the new folder once the agent had moved there. The listing then fails, and every check waits on the listing, so every check is lost.
2. **The engine fails on a folder that is gone.** It resolves the folder's links first, which fails with `ENOENT`. Until the agent moves, its calls can name such a folder.

Source: `cmod log`, in #th_yriflg36hh2m.

## rulebook

### Capabilities

none change. These lines hold again for a session whose folder is gone:

- An agent can read every rule that covers a file before it writes that file.
- An agent can have its write refused, with the line it broke, before the file changes.
- An agent can have its final reply refused, so it writes the reply again.
- An agent can have a shell command, a tool call, or a Board post refused before it runs.

### Precedent

ESLint, as `Precedent.md` says. ESLint takes its base folder from where it runs, and finds a file's config from the file's own folder and up. rulebook already walks up when a written file's folder does not exist yet. The session's folder will follow the same rule. No deviation is added.

### API changes

none.

### Depends on

- cmod, as today

## Overlaps

none. cmod owns where a session runs. rulebook owns which rules cover it.

## UX changes

none.

## Architecture

1. It copies ESLint alone.
2. ESLint still holds for the whole Module.
3. The work needs one fact, the folder the agent works in, which each tool call already carries.
4. Today's Architecture supports that. `existingFolder` already gives the nearest folder that exists.

**The mod lists the rules of the project, or of the folder the agent works in when the project's folder is gone.** `listed` in `src/mod.tsx` will take the folder of the tool call it serves, or `sessions.current.cwd` where there is no call. A call inside the project costs nothing more. A call outside it asks `fs.exists` once, and the project's listing stays while its folder exists, so a visit to another folder never swaps the rules.

For the PHP# builder, the listing's root becomes `worktrees/laws`. Its file is then `sharp/mago/...` again, which the files of `sharp/require-rustfmt` match.

**The engine resolves a missing folder to the nearest one above it that exists.** `projectRoot` in `engine/src/config.ts` will start from `existingFolder(folder)`. Every question finds its project there. `fileRoot` in `engine/src/edit.ts` will compare the written file with the session's folder through `realFile`, which accepts a path that does not exist. The rules listing will ask git for the files of the project's folder.

**The special case goes.** The `record` question returned nothing for a missing folder. That check is deleted, and with it the "no project" answer in the server.

One gap stays. Between the rename and the agent's first command in the new folder, nothing names the new folder. A call then names the old folder, or an empty folder Claude Code makes in the home folder, which has no project above it. Until the agent moves, a write is checked by its own file's rules, and a reply by the rules of the nearest folder above the one its session names.

## Verification

- `bun test tests/mod.test.ts -t "project folder was renamed"` passes: the file in the renamed folder shows its rules by its path in that folder, and a visit to another folder keeps the project's listing. On today's code it fails.
- `bun test engine/tests/serve.test.ts -t "folder was removed"` passes: a write, a reply, and a message from a removed folder are each refused. On today's code the write fails with status 500.
- `bun test` passes whole.
- In a live session whose worktree is renamed while it runs, a read of a file that only a project rule for `deep/**/*.txt` covers shows that rule. The released version runs the same steps beside it.
- A Write with an em dash, sent to `rulebook hook PreToolUse` with a `cwd` that does not exist, is refused. Today it exits 0 with "rulebook did not check this: ENOENT".

## Done when

- An agent whose worktree was renamed sees the rules of each file it reads or writes there, and its writes, commands, and replies are checked.
- That same Write from a removed folder is refused by the rules of the written file's folder.

## Revisions

1. The first design, for a removed folder alone.
2. The folder of the session this was filed for was renamed, not removed. The mod now follows the agent to its new folder.
