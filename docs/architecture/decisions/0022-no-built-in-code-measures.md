# rulebook ships no checks for complexity, import loops, or similar code

We designed built-in checks that refuse a function or class that is too complex, an import loop, or duplicated code. We replayed 30 days of commits through the first designs and dropped them all, because nothing in our code showed a problem they would have solved.

Rejected: a standard library of code measures. A project that needs one turns on a linter that has it, or writes the rule.
