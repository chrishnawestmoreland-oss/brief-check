# Lock out accounts after repeated failed logins

## Goal

Users should be able to trust that a stolen password cannot be tried forever: after 5 failed login attempts, the account locks for 15 minutes.

## Scope

Implement the lockout in the `login` function in `src/auth.ts`.

## Acceptance

- Run `npm test` — all tests pass.
- A 6th failed login within 15 minutes should return a 423 response.

## Implementation

1. In `src/auth.ts`, call `getSession` with the `token` argument and assign the result to `session`.
2. Call `logout` with the `token` when the `session` is missing.
3. In `login`, set the `token` field on the returned `session` object.
4. Declare a local `session` variable and pass `token` to `getSession` before returning.
5. Name the new check `getSession` and have it return the `session` or undefined.
