# Week 1: Production basics

Branch: `week-01-production-basics` · Roadmap: phase 1

## Goal

Harden the single-server app before scaling it: config, logging, security headers, CORS, rate limiting, graceful shutdown, health checks, and the cart race conditions (#2, #3, #8, #9, #11 in ROADMAP.md).

## Plan

1. Env validation and config module
2. `pino` logging with request IDs
3. `helmet` + restricted CORS (Express and Socket.IO)
4. Rate limiting on `/api/auth/*`
5. Atomic cart updates + a test firing parallel requests
6. Graceful shutdown + `/health/live`, `/health/ready`

## What changed

### 1. Env validation and config module

- `config/env.js`: `parseEnv(env)` validates with `zod` and returns a frozen `{ env, isProduction, port, mongoUri, jwt: { secret, expiresIn } }`, or throws one error listing every problem.
- `config/index.js`: `parseEnv(process.env)`, required everywhere instead of reading `process.env` directly (`server.js`, `socket.js`, `config/db.js`, `authController`, `authMiddleware`).
- `server.js` prints the problem list and exits with code 1 when config is invalid.
- New `NODE_ENV` (`development` default). In `production`, `JWT_SECRET` must be 32+ characters.
- `tests/config.test.js` (12 tests); `tests/setupEnv.js` sets a placeholder `MONGO_URI`.

## What I learned

- **Fail fast:** a typo in `PORT` or a missing secret should stop the deploy at boot, not surface as a 500 on the first login an hour later.
- **Env values are always strings.** `PORT=abc` used to pass `process.env.PORT || 3000` and crash in `listen`; `z.coerce.number()` converts and checks it.
- **One place for defaults.** `JWT_EXPIRES_IN || "1h"` lived in the controller; now every default is in the schema.
- **`jsonwebtoken` reads `"3600"` as 3600 *milliseconds*.** The schema requires a unit (`15m`, `1h`).
- **Never echo values in config errors:** the variable might be a secret and logs get shipped elsewhere.
- **Per-environment rules:** a short secret is fine locally, refused in production (`superRefine`).
- Keeping `parseEnv` pure (env passed in) makes it testable without touching `process.env`.

## Open questions

_(fill in as we go)_
