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

### 2. Structured logging with request IDs

- `utils/logger.js`: one `pino` logger. JSON lines in production, one coloured line per entry in development (`pino-pretty`, a dev dependency). Redacts `authorization`, `cookie`, `set-cookie`, `password` and `token`. `createLogger(options, destination)` lets tests capture output.
- `middleware/requestLogger.js` (`pino-http`), mounted first in `app.js`: one line per request (`GET /api/cart 401`, plus `req.id`, status, `responseTime`); 4xx logs as `warn`, 5xx as `error`; static files are skipped; headers aren't logged.
- Request IDs: a valid incoming `X-Request-Id` (≤64 chars of `A-Za-z0-9_-`) is reused, otherwise a UUID is generated. Either way it's sent back in the `X-Request-Id` response header and is on `req.log`.
- The error handler logs with `req.log.error({ err })`, so a 500's stack trace carries the request ID.
- `socket.js` uses a child logger per socket (`socketId`, `userId` on every line). `config/db.js` and `server.js` log through pino; `config/db.js` logs only the error message (the error can contain the URI).
- New `LOG_LEVEL` setting (default `info`, `silent` when `NODE_ENV=test`).
- `tests/logging.test.js` (13 tests).

## What I learned

- **Fail fast:** a typo in `PORT` or a missing secret should stop the deploy at boot, not surface as a 500 on the first login an hour later.
- **Env values are always strings.** `PORT=abc` used to pass `process.env.PORT || 3000` and crash in `listen`; `z.coerce.number()` converts and checks it.
- **One place for defaults.** `JWT_EXPIRES_IN || "1h"` lived in the controller; now every default is in the schema.
- **`jsonwebtoken` reads `"3600"` as 3600 *milliseconds*.** The schema requires a unit (`15m`, `1h`).
- **Never echo values in config errors:** the variable might be a secret and logs get shipped elsewhere.
- **Per-environment rules:** a short secret is fine locally, refused in production (`superRefine`).
- Keeping `parseEnv` pure (env passed in) makes it testable without touching `process.env`.
- **Structured logs are data, not text.** `{"reqId":"…","userId":"…"}` can be filtered and counted in a log tool; `"User connected: 123"` can only be grepped.
- **A request ID ties lines together.** With many concurrent requests, log lines interleave; the ID picks out one request's story. Returned to the client, it's what a user quotes in a bug report.
- **Never trust an incoming ID blindly.** It's client input: a value with a newline could forge a fake log line (log injection), so only short plain IDs are reused.
- **Child loggers** (`logger.child({ userId })`) attach context once instead of repeating it in every call.
- **Redact at the logger**, not at each call site: one forgotten `logger.info(req.headers)` would otherwise leak a token.
- **Express strips a router's mount path from `req.url`** inside the router; `req.originalUrl` keeps it. The first version logged `GET / 401` for `/api/cart`, and a test now guards it.
- `pino-pretty` runs in a worker thread; pino still flushes it before `process.exit`, so the fatal line before a failed startup isn't lost (checked by hand).

## Open questions

_(fill in as we go)_
