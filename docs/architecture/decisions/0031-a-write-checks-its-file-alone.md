# A write checks its file alone where that is less work

Jordan wants a write checked in under 350 ms, and nothing may stay loaded between two writes. So Bun checks the written file with what it imports and the types the project adds for every file. It checks the whole project only where that loads fewer files. A type that only a package adds joins once a finding names something the package adds, and a commit still checks everything.

In Dent the median write works for about 290 ms, and the whole project works for 508. In constructor a file loads about 1,900 files alone and the whole project about 1,000, so the whole project stays the check there.

Rejected:

- The whole project at every write, for its work in Dent.
- Every package that adds types beside each file, because 440 files then load that most files never need.
- Each package's types packed into one file, because packing takes a minute after each install.
