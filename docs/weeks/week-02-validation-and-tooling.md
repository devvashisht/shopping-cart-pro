# Week 2: Validation and tooling

Branch: `week-02-validation-and-tooling`, with one branch per step (`week-02/step-NN-<slug>`) · Roadmap: phase 1 (the rest of it)

## Goal

Finish phase 1:
- a linter and formatter that check every later change
- every route validating its input against a schema, with NoSQL operator injection shown and closed
- compressed responses and static files the browser can cache

Also fill one testing gap: live socket events tested in Jest.

## Plan

1. ESLint + Prettier: `npm run lint` and `npm run format:check`, and fix what they find. This goes first, so every later step is checked.
2. NoSQL operator injection: tests first, showing that a JSON body like `{ "email": { "$gt": "" } }` reaches MongoDB as a query operator. Then close it, with Mongoose's `sanitizeFilter` as a global backstop.
3. Schema validation per route with `zod`: a `validate({ body, params, query })` middleware replacing the hand-written checks, with one 400 shape for every route.
4. `compression`, plus `Cache-Control` and `ETag` for static files; pages and the API stay uncached.
5. Socket event tests in Jest: `cart:updated` reaches every tab of the same user and never another user.

## What changed

## What I learned

## Open questions
