# `release.yml` skips the commit a release makes itself, by its message

`cmod publish` commits `marketplace.json` to the `release-<version>` branch it runs on and pushes it with the deploy key in `RELEASE_DEPLOY_KEY`. A deploy key's push starts workflows, so a release's own commit started a second run, which failed trying to publish the version again.

- The job is skipped for a commit whose message starts with `release v`, the message `cmod publish` writes.
- The commit that lists the version on `main` starts none either, because `release.yml` runs only on `release-*` branches.

Rejected: a path filter for `marketplace.json`. A release pushes a commit that is already on `main`, so the push has no changed file, and GitHub starts no run for a workflow with a path filter then.

Rejected: pushing release commits with the workflow's token, which `main`'s ruleset refuses because GitHub lets no app bypass a ruleset on a personal account.
