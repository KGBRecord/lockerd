---
name: verify-before-done
description: Use when about to report work done. Prove it at runtime.
---

# Verify before done

1. `bun --version` matches `.bun-version`.
2. `bun check` exits 0.
3. Run the changed code (`bun index.ts` for the entry point) and read the output.
4. `bun test` once test files exist. With none it exits 1: report "no tests", not a pass.
5. Report the exact command and output, what it proves, and what was NOT verified.

A type check or build alone is not proof. Never reuse stale output. A new check must be seen failing on bad input.
UI, once it exists: drive the real page in a headed browser, desktop and mobile, with screenshots.
