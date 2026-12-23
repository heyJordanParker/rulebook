# Only a config turns a check on (not built)

rulebook adds no rule and runs no linter by itself. A project's config or the person's global config turns each one on, so installing or updating rulebook never changes how a project works. Today `rulebook/no-self-approval` is on without a config.

The global config applies in every project, although no modern linter has one, because a lesson learned in one project then holds in all of them.

Rejected: checks that are on by default, because they change projects that never asked for them.
