# Rules load once and reload when a rule file changes

A session loads its rules once, and loads them again when a rule file changes. A rule file that fails to load is reported once for each load.

Rejected: reporting the failure once in every session, because the same error then reaches people who did not cause it and cannot tell whether it is new.
