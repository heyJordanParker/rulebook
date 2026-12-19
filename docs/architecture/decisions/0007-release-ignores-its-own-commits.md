# `release.yml` ignores a push that changes only `marketplace.json` or the formula

`release.yml` pushes its own commits with the deploy key in `RELEASE_DEPLOY_KEY`, and a deploy key's push starts workflows.

- A release's own commit started a second release run. That run found npm not yet showing the new version and failed trying to publish it again.
- So a push that changes only `marketplace.json` or `Formula/rulebook.rb` starts no release.

Rejected: pushing release commits with the workflow's token, which `main`'s ruleset refuses because GitHub lets no app bypass a ruleset on a personal account.
