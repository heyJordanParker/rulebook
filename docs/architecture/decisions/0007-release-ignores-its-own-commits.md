# `release.yml` ignores a push that changes only `marketplace.json`

`release.yml` pushes its own commits with the deploy key in `RELEASE_DEPLOY_KEY`, and a deploy key's push starts workflows.

- A release's own commit started a second release run. That run found npm not yet showing the new version and failed trying to publish it again.
- `cmod publish` commits `marketplace.json` to the `release-<version>` branch it runs on, so a push that changes only that file starts no release.
- The commit that lists the version on `main` starts none either, because `release.yml` runs only on `release-*` branches.

Rejected: pushing release commits with the workflow's token, which `main`'s ruleset refuses because GitHub lets no app bypass a ruleset on a personal account.
