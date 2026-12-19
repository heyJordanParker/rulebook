# `model: jev` sends one question per line, in windows of `WINDOW` characters

An agentic rule with `model: jev` sends one `noul` question per line, grouped into windows of `WINDOW` characters.

- Jev refused a request of 1,100 lines at once.
- It sends the model name `jev-latest`, because TypeSafe refuses `jev`.

Rejected: sending the whole file in one request, which Jev refuses past its size limit.
