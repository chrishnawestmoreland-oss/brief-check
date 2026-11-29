# Refresh the session store

## Goal

Users should stay logged in across deploys, so sessions should survive a restart.

## Scope

Refactor `src/auth.ts` to store sessions in Redis instead of the in-memory map.

## Acceptance

- Run `npm test` — all tests pass.
- A session created before a restart should still be valid after it.

## Constraints

Do not touch `src/auth.ts` — it is owned by the payments team and frozen this week.
