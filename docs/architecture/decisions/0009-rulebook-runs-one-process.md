# rulebook runs at most one process of its own

One mod must not fill a computer with processes, so rulebook keeps at most one running, however many projects and linters it checks.

A newer version's server replaces an older one's, and an older program asks the newer server, so an update never leaves two.

Rejected: a running process for each linter, because their number grows with every project and linter.
