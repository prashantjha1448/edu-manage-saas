# STRICT WORKING RULES

1. One milestone group at a time, then stop for user "go".
2. Never edit an applied migration. Fix with a new numbered one. Show every new SQL file in full before user says "migrate".
3. Never print or commit secrets. No `git reset --hard`, force push, `rm -rf`, `DROP` or `TRUNCATE` without asking. Every `DELETE`/`UPDATE` has a `WHERE`.
4. Report only real command output. No "done" without lint and tests passing.
5. Every endpoint: authenticate, role/context check, `school_id` from the server only, validation, rate limit, an IDOR test.
6. Design tradeoffs: give options with a recommendation.
7. User tests manually. Write `docs/TEST_R0_R1.md` (and per-stage test guides) with exact manual steps. Do not make user paste outputs back unless something fails.
