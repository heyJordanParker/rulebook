# Checks after the session's folder is gone

## Problem

An agent goes on working after its worktree was removed, and rulebook then checks nothing it does. Each write, command, and reply goes through, and the agent sees no rules. Jordan reads the unchecked result.

This happened in one session, titled PHP# laws lane builder. rulebook's log counts 397 failures there from #time:2026-12-22T11:57Z to #time:2026-12-23T06:14Z, all for one deleted folder. How often other sessions lose their folder is unknown. The need has no end date, because finished worktrees are removed for good.

rulebook finds a project from the session's folder. It resolves that folder's links first, which fails with `ENOENT` when the folder is gone. The mod and the hooks let a call through when a check fails to run.

Source: `cmod log`, in #th_yriflg36hh2m. The lost Capability is "An agent can have its write refused, with the line it broke, before the file changes."

## rulebook

### Capabilities

none change. These lines hold again for a session whose folder is gone:

- An agent can read every rule that covers a file before it writes that file.
- An agent can have its write refused, with the line it broke, before the file changes.
- An agent can have its final reply refused, so it writes the reply again.
- An agent can have a shell command, a tool call, or a Board post refused before it runs.

### Precedent

ESLint, as `Precedent.md` says. ESLint 10 finds a file's config from the file's own folder and up. rulebook already does that for the file an agent writes: when its folder does not exist yet, it starts from the nearest folder above that does. The session's folder will follow the same rule. No deviation is added.

### API changes

none.

### Depends on

- cmod, as today

## Overlaps

none. cmod owns where a session runs. rulebook owns which rules cover it.

## UX changes

none.

## Architecture

1. It copies ESLint alone, whose config lookup walks up from a folder.
2. ESLint still holds for the whole Module.
3. The work needs one fact, the session's folder, which each question already carries. The project is worked out from it.
4. Today's Architecture supports that. `existingFolder` already gives the nearest folder that exists.

**One place resolves the folder.** `projectRoot` in `engine/src/config.ts` will start from `existingFolder(folder)`. Every question finds its project there, so commands, replies, messages, the rules listing, and `rulebook check` are all covered. `fileRoot` in `engine/src/edit.ts` will compare the written file with the session's folder through `realFile`, which already accepts a path that does not exist. The rules listing will ask git for the files of the project's folder, where git can run, in place of the session's.

**The session's folder itself stays as sent.** A relative path in a call still resolves against the folder the agent named.

**The special case goes.** The `record` question returned nothing for a missing folder. That check is deleted, and with it the "no project" answer in the server, because every question then has a project.

For a removed worktree inside its project's folder, the nearest folder above belongs to the project's main checkout, so the project's own rules apply. For a removed folder outside any project, the global rules apply.

## Verification

- `bun test engine/tests/serve.test.ts -t "folder was removed"` passes. A write, a reply, and a message from a removed folder are each refused, and the rules listing equals the project's. On today's code the write fails with status 500.
- `bun test` passes whole.
- A Write with an em dash, sent to the built `rulebook hook PreToolUse` with a `cwd` that does not exist, is refused. Today it exits 0 with "rulebook did not check this: ENOENT".
- A checked write keeps its time, because the change adds one `existsSync` per question.

## Done when

- That same Write is refused by the rules of the written file's folder.
- An agent whose folder was removed has its reply and its commands checked, and sees its rules.

## Revisions

1. The first design.
