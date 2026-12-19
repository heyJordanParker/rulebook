# A script rule's visitors run from one ast-grep `findAll`

`visited` collects the node kinds a rule's visitors name with one `findAll` and calls each visitor on its matches.

- Visiting every node of the tree took 45 times as long.
- So a script rule gets no selectors and no `:exit` visitors.

Rejected: walking every node as ESLint does, which costs 45 times the check time.
