# Lock out accounts after repeated failed logins

## Goal

Users should be able to trust that a stolen password cannot be tried forever: after 5 failed login attempts, the account locks for 15 minutes.

## Scope

Add the lockout to the `login` function in `src/auth.ts`. The session helpers in the same file stay as they are.

## Acceptance

- Run `npm test` — all tests pass.
- A 6th failed login within 15 minutes should return a 423 response with the message "account locked".
- A correct password after the lockout expires should return a normal session.

## Constraints

- Do not modify `src/cart.ts`.
- No new dependencies.

## Context

Currently there is no limit on login attempts, so credential-stuffing bots can try passwords indefinitely. Support has seen a spike in account-takeover reports this month.

## Example

```
curl -X POST /login -d '{"email":"a@example.com","password":"wrong"}'
# 5 times → 6th attempt returns:
# {"error": "account locked", "retryAfter": 900}
```
