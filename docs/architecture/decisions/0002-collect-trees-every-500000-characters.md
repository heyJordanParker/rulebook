# `collectTrees` collects garbage after every 500,000 parsed characters

ast-grep frees a syntax tree only after two garbage collections, and JavaScriptCore never counts a tree's native memory, so the engine never collects on its own while trees pile up.

- Without `collectTrees`, the server held 8 GB of trees.
- 500,000 parsed characters bounds the trees a worker holds between collections.

Rejected: leaving collection to JavaScriptCore, which never sees the trees' memory.
