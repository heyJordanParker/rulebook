# Each project decides when its slow checks run

rulebook is not a tool for commits. It gives a project the command that runs its slow checks, and the project starts it by hand, before a commit, in CI, or not at all, as projects do with their end-to-end tests.

Rejected: tying slow checks to the commit, because rulebook cannot hook every agent's commit reliably and a commit is only one of several moments a project may pick.
