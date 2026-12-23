# No workflow runs on a Mac

CI and releases run on GitHub's Linux machines, because every push is already tested on the Mac it was written on, and GitHub's Macs start late or never.

- The full suite passes on Linux except the two memory tests, which read a Mac's own memory counter. They run on the Mac before each push.
- zig builds the macOS programs on Linux and signs the arm64 one, and a Mac runs it.

Rejected: GitHub's Intel Mac, because rulebook does not spend time on Intel Macs, and the checks took several times longer there.

Rejected: a release built by hand on a Mac, because npm's provenance needs a release that GitHub built.
