# A rule gets the whole file and its syntax tree

A rule runs on a file. rulebook gives it the file as a structure, and the rule finds in it whatever it needs. A rule about code reads the syntax tree, because comparing text flags comments and strings and misses the same code written another way.

Rejected: handing a rule only the parts rulebook picked, such as the functions a file calls, because rulebook would then decide what a rule can check.
