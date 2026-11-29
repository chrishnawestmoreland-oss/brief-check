# Charge cards at checkout

## Goal

Users should be able to pay by card at checkout, so completed orders should be charged exactly once.

## Scope

Wire the `chargeCard` helper into `src/billing.ts` and call it from the checkout flow.

## Acceptance

- Run `npm test` — all tests pass.
- A successful charge should return a receipt id.

## Context

Currently checkout only supports bank transfer, because card payments were never wired up.
