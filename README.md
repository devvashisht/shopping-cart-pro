# Limits on requests and login attempts

**Week 1, step 4** of making this shopping cart production-ready. Fixes #8 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Each IP address may send only so many API requests, and only a few failed logins, in 15 minutes.

## The problem

- A script could try thousands of passwords a minute.
- One client could flood the server and slow it down for everyone.

## How it works

1. Two counters per IP address, using `express-rate-limit`: 300 requests on `/api`, and 10 **failed** requests on `/api/auth`.
2. Successful logins don't count, so an office sharing one IP isn't blocked.
3. Over the limit, the answer is 429 with a `Retry-After` header.
4. The check runs before the request body is read, so refused requests cost little.

## What changed in the code

| File | Change |
|---|---|
| [middleware/rateLimit.js](middleware/rateLimit.js) | new: both limiters |
| [app.js](app.js) | puts them before the body parsers |
| [config/env.js](config/env.js) | new `RATE_LIMIT_API_MAX`, `RATE_LIMIT_AUTH_MAX` and `TRUST_PROXY` settings |
| [tests/rateLimit.test.js](tests/rateLimit.test.js) | new: 9 tests |
| [tests/setupEnv.js](tests/setupEnv.js) | very high limits, so other tests aren't blocked |

Small changes also in: [.env.example](.env.example), [package.json](package.json), [tests/config.test.js](tests/config.test.js).

The key part, shortened:

```js
function createAuthLimiter({ limit = config.rateLimit.authMax } = {}) {
    return createLimiter({
        name: "auth",
        limit,
        message: "Too many attempts. Please try again later.",
        skipSuccessfulRequests: true
    });
}
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-01-step-03...week-01-step-04)

## Benefits

- Guessing passwords from one address becomes far too slow to be useful.
- A runaway script can't take the whole server.
- Clients are told their limits and when to try again.

## Proof

- 9 tests, including that a faked `X-Forwarded-For` header doesn't buy a new limit.
- Checked on a running server: 10 wrong passwords got 401, the 11th got 429.

## Limits

- Counters are in memory, so they reset on restart and aren't shared between servers (#12).
- The limit is per IP. An attacker with many addresses can still target one account (#13).

## Try it

```
npm install
npx jest tests/rateLimit.test.js
```

---

Previous: [Security headers and a list of allowed origins](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-03-security-headers) · Next: [Cart changes that never get lost](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-05-atomic-cart)
