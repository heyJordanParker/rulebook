# A session in Claude Code

## Give an agent work
Sees: nothing new. The agent has read each rule that covers every file, message, and command as its session starts, and each rule that covers a file as it first reads or writes that file.
Goes to: stays

## Watch an agent break a rule
Sees: under the agent's call, `Command refused. Fix every error, then send it again.`, or `Edit to <file> refused. Fix every error, then edit again.` Then a line per finding with its line number, `error` or `warning`, the rule's name, and what is wrong, with the text it flags quoted under it and the fix when the rule gives one. The agent's next try follows. When the same refusal comes back, it opens with `Refused again (attempt 2) for the same errors.`
Goes to: stays

## Watch an agent get a warning
Sees: under the call, `Command allowed with warnings:` and the findings. The call has run. A PHP# write also shows each error it causes in another file, as `This write breaks <file>, line <line>:` and the error.
Goes to: stays

## Watch an agent edit a file with old mistakes
Sees: the findings of the lines the edit wrote, then one line that counts the rest, such as `3 more errors in this file were there before this edit.`, with the command that lists them.
Goes to: stays

## Read a reply that broke a rule
Sees: the reply, the refusal under it, and the agent's whole reply written again. It is refused once a turn, so the second reply ends the turn.
Goes to: stays

## Answer for a call a rule asks about (to remove)
Sees: Claude Code's own permission question for that call, with `Command needs your approval:` and the finding as its reason.
Goes to: stays

## Meet a check that could not run
Sees: a red toast with the reason when no rule could check the call. The call runs unchecked. One rule or linter that did not run shows no toast.
Goes to: the Log in cmod's Settings, which holds the rule or linter and why it did not run

## Type /rulebook
Sees: `/rulebook` in the command list with what it does and `[files]`, the files to name. Naming none checks every Prompt and file a rule covers.
Goes to: the results

## Ask for a rule with /rulebook:write-rule
Sees: the agent writes the rule with the examples it must flag and the ones it must leave alone, and runs the check that proves them. The rule holds from the next call, with no restart.
Goes to: stays

# The results of /rulebook

## Open them before a run
Sees: `Run /rulebook to check every Prompt in this project.`
Goes to: stays

## Wait for a run
Sees: `Checking every Prompt in this project with every rule…`, or the files they named in its place.
Goes to: stays

## Read the findings
Sees: the count of errors, warnings, and files in bold. Then each file with a finding, its path in bold, and a line per finding with its line number, `error` or `warning`, the rule's name, and what is wrong. A rule that did not run stands dim under the file with the reason.
Goes to: stays

## Read a run that failed
Sees: `rulebook failed:` and the reason.
Goes to: stays

# A terminal

## Install or update rulebook
Sees: `cmod install heyJordanParker/rulebook` puts it into Claude Code and in the terminal, `brew install heyJordanParker/rulebook/rulebook` in the terminal alone, and `bun add -d @cmodjs/rulebook` in one project, for each teammate and for CI.
Goes to: stays

## Set up a project with rulebook init
Sees: a line per file it wrote, with the file's path and what the file now does: the config, each agent harness's hooks, and with `--git-hook` and `--ci` the commit hook and the pull request check. In a project that has it already, `rulebook is already set up here.`
Goes to: stays

## Check a project with rulebook check
Sees: each file with a finding, and under it a line per finding with its line number, `error` or `warning`, the rule's name, and what is wrong, with the flagged text quoted. The last line counts the errors, warnings, and files.
Goes to: stays

## Check only some files
Sees: the same list for the files they name.
Goes to: stays

## Check a command without running it
Sees: with `--command=<line>`, the refusal an agent would read, or nothing when no rule flags it.
Goes to: stays

## Check a text before it is written
Sees: with `--stdin-file-path=<path>`, the refusal an agent would read for that file or reply, or nothing when no rule flags it.
Goes to: stays

## Find a slow check
Sees: with `--profile-rules`, a table under the findings, the slowest first, with the total, average, shortest, and longest time, how much of the total it waited, and the count of each rule, linter, and step. A time is processor time plus waits, and never holds the queue for a processor.
Goes to: stays

## Leave rules out of a check
Sees: with `--skip=<name>`, the findings without that rule, folder of rules, or linter.
Goes to: stays

## Commit
Sees: nothing new when the commit adds no error. Else `Commit refused. Fix every error, stage the fix, then commit again.`, the findings on the lines the commit wrote, and the count.
Goes to: stays

## Let a refused call through with rulebook approve
Sees: `rulebook allows <the command or file> once in the next 10 minutes, whatever rule refuses it.` `--within` changes the minutes. An agent that runs it is refused.
Goes to: stays

## Read what was refused with rulebook log
Sees: a line per call, the newest last, with its time, `refused`, `asked`, `warned`, `shadow`, or `approved`, the rules, and the command or file. `--all` lists every project's calls.
Goes to: stays

## Read how it goes with rulebook status
Sees: the version and the project, whether the engine runs, which agent harnesses are hooked, how many calls were refused, asked about, warned on, shadowed, and approved, and the rules that fired most with their counts.
Goes to: stays

## Find what is wrong with rulebook doctor
Sees: a line per part with a check mark or a cross: the program, the engine, the rules, each harness's hooks, and the commit hook. Under a cross stands the command that fixes it, and the last line counts the things to fix.
Goes to: stays

## List the rules that are on with rulebook inspect rules
Sees: each folder with its rules, their descriptions, and the files they cover, as JSON.
Goes to: stays

## Remove it with rulebook uninstall
Sees: a line per file it changed or deleted. Their own config and rules stay.
Goes to: stays

## Complete a command with Tab
Sees: rulebook's commands and flags, once they load what `rulebook completions <shell>` prints.
Goes to: stays

# Another agent harness

## Watch an agent break a rule there
Sees: the same refusal, where that harness shows a refused call. A rule that asks is a question in Cursor, and a refusal in each harness that can't ask.
Goes to: stays

## Meet a check that could not run there
Sees: `rulebook did not check this:` and why. The call runs.
Goes to: stays

# A pull request on GitHub

## Read its check
Sees: the `rulebook` check, passed or failed, and in its log the findings of the whole project. It also fails on each rule the pull request weakens, and a weaker rule with a reason in the config shows as a warning with that reason.
Goes to: stays
