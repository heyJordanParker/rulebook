# Only markdown files are Prompts

A CLAUDE.md can import any file, and rulebook counts an imported file as a Prompt only when it is markdown.

Rejected: counting imported code and `.txt` files, because nobody has a reason to import those into instructions, and every write to a code file would then have to check whether a CLAUDE.md imports it.
