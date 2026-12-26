# What was measured for the table of slow checks

Each run was on a 12-core Mac with Bun 1.5.0, and each was made twice. A time is in milliseconds.

## Three programs at once, at a load of 270 to 330

- A program that only waited for its input ran 64,800 and 49,000 on the clock. It showed 64,300 and 48,800 of waits.
- A program that only worked took 64,100 and 48,800 on the clock for 2,400 of processor time. It showed 0 of waits.
- A shell whose child only worked showed 0 of waits.

A look with `ps` took 160 to 250 on the clock, and 44 of processor time.

## Both kinds of rules on one thread, at a load of 227 to 264

Twelve static rules of 50 each ran while three rules that ask a model were open:

- Each static rule showed 50 of work in both runs.
- The rule whose program only waited showed 2 of work, and 37,734 and 14,403 of waits, of 41,314 and 15,663 on the clock.
- The rule whose request stayed open showed 0 of work, and the same waits.
- The rule whose program only worked showed 2,448 and 2,396 of work, and 0 of waits.
- Reading an answer about 500 lines took 0.17 and 0.15 of the thread's work.

The thread's own reading over a model rule was 615 and 612. All of that was the work of the static rules.

## One real rule that asks Claude, at a load of 150 to 290

- `ps` found `claude` ready to run at each of 37 looks over 46,000 on the clock, for 2,251 of processor time. One of its threads was ready at every look with no processor time of its own.
- `claude` reports a `duration_api_ms` of 0 for a Skill that runs as a fork, and each rule is one.
- From each message to the assistant message after it, a run of 41,290 on the clock showed 35,041 of waits and 2,378 of work.
- A run that wrote 4,584 tokens had 33,622 between its first message and its result.
