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

### 3. Security headers and restricted CORS (fixes #9)

- `middleware/security.js`, mounted right after the request logger:
  - `helmet` with a strict CSP: `default-src`, `script-src`, `style-src`, `connect-src` are `'self'`; `img-src 'self' data: https:` (product images are external URLs); `frame-ancestors 'none'`; `object-src 'none'`. No `unsafe-inline` anywhere, since the views have no inline scripts or styles. Also `nosniff`, no `X-Powered-By`, and the rest of helmet's defaults.
  - HSTS and `upgrade-insecure-requests` only when `NODE_ENV=production`.
  - `cors` allowing only origins in the new `CORS_ORIGINS` setting (empty by default). It answers preflights for `Authorization` and `Content-Type` and exposes `X-Request-Id`.
- `socket.js`: `origin: "*"` replaced by `CORS_ORIGINS`, plus `allowRequest`, which refuses any connection whose `Origin` is neither this server nor allowlisted, on every transport, and logs a warning.
- `utils/origin.js`: `isOriginAllowed`, the shared rule.
- `CORS_ORIGINS` is validated: each entry must be exactly `scheme://host[:port]`; `*`, paths and trailing slashes are rejected.
- `tests/security.test.js` (19 tests: headers, CORS, preflights, the origin rule, and real Socket.IO clients over both transports). Checked in Chrome: no CSP violations on any page, and the e2e flow passes.

### 4. Rate limiting (fixes #8)

- `middleware/rateLimit.js` (`express-rate-limit`), 15-minute window per IP:
  - API limiter on `/api`: 300 requests (`RATE_LIMIT_API_MAX`).
  - Auth limiter on `/api/auth`: 10 **failed** requests (`RATE_LIMIT_AUTH_MAX`, `skipSuccessfulRequests`), so correct logins never use up the allowance.
  - 429 with `{ success: false, message }`, a `Retry-After` header, and standard `RateLimit` / `RateLimit-Policy` headers. The login page already shows the message.
- Mounted in `app.js` after CORS (so preflights aren't counted) and before the body parsers (blocked requests aren't parsed). `/api/health`, pages and static files aren't limited.
- New `TRUST_PROXY` setting (default `0`) sets Express's `trust proxy`, which decides `req.ip`.
- Tests run with very high limits (`tests/setupEnv.js`); `tests/rateLimit.test.js` (9 tests) builds limiters with limits of 2-3 around the real auth routes. Checked live: 10 × 401, then 429 with `Retry-After: 899`.
- New known problems in ROADMAP.md: #12 (in-memory counters, phase 5) and #13 (per-IP only, phase 2).

### 5. Atomic cart updates (fixes #2, #3)

- `tests/cartConcurrency.test.js` (10 tests) was written first. On the old code 8 failed: a double-clicked first add returned 500 (#3); 50 parallel adds left quantity **3 instead of 51** (#2); with stock 5, 15 of 20 parallel adds failed with 500 instead of 400.
- `controllers/cartController.js`: every change is one conditional `Cart.updateOne`:
  - add: `ensureCart` (upsert on the unique `user`; a duplicate-key error from a parallel insert is ignored), then `$inc` on `items.$.quantity` where `$elemMatch: { product, quantity ≤ stock − n }`, else `$push` where the product isn't in `items` yet; up to 3 attempts.
  - increase: `$inc` where `quantity < stock`. Decrease: `$inc −1` where `quantity > 1`, else `$pull` where `quantity` is exactly 1.
  - remove: `$pull`.
  - When an update matches nothing, `cartItemProblem` reads the cart to pick the same error messages as before. A new 409 covers a decrease that loses every retry to other requests (very rare).
- `utils/cartSummary.js`: reads the cart and products with `.lean()`; deleted products are removed with `$pull`, not by saving the array (that also wiped concurrent adds).
- Responses, messages and socket events are unchanged: all 48 existing cart tests and the e2e flow pass. The concurrency tests passed 8 runs in a row.
- `e2e/cart-concurrency.js` (`npm run test:e2e:concurrency`; `npm run test:e2e` now runs both browser tests): 6 scenarios in real Chrome, several tabs of one user clicking at once. A Playwright route gate releases the requests together. Against the old code all 6 fail the way a user would see it:

  | Scenario | Old code |
  |---|---|
  | Add in 2 tabs, empty cart | one tab shows "Internal server error" |
  | 5 tabs add at once | quantity 4 instead of 6 |
  | `+` in 2 cart tabs | quantity 2 instead of 3 |
  | 1 unit left, 3 tabs add it | all 3 told "Product added", though only 1 unit was left (the test stops there; the final quantity wasn't checked) |
  | `×` in 2 tabs | one tab shows "Internal server error" |
  | `−` at quantity 1 in 2 tabs | 500 |

  The new code passes all 6, with no 5xx and no browser errors.

### 6. Graceful shutdown and health checks (fixes #11)

- `routes/healthRoutes.js`, mounted at `/health` before the rate limiters:
  - `/health/live`: 200 whenever the process answers. It doesn't check the database on purpose: if MongoDB is down, restarting every app server doesn't help.
  - `/health/ready`: 200 with `data: { database: "connected" }`; 503 when `mongoose.connection` isn't connected, or while shutting down (checked first).
  - Both send `Cache-Control: no-store`. `/api/health` is kept unchanged for existing callers.
- `utils/shutdown.js`: `createShutdown(...)` returns `shutdown(signal)`. In order: set `app.set("shuttingDown", true)`, `io.close()` (disconnects every socket, then `server.close()`: no new connections, wait for open ones), close the database, exit 0. A timer (`SHUTDOWN_TIMEOUT_MS`, default 8000) cuts the remaining connections with `closeAllConnections()` and exits 1; a second signal exits 1 at once. Everything is passed in, so the tests use a real server with a fake `exit`.
- `server.js` calls it on `SIGTERM` and `SIGINT`. `config/db.js` gains `disconnectDB`.
- `middleware/shutdown.js`: responses say `Connection: close` while shutting down, so clients open a new connection (to another instance) for their next request.
- `middleware/requestLogger.js`: successful health checks aren't logged; failing ones log as `warn`.
- New `SHUTDOWN_TIMEOUT_MS` setting (1000-120000). The 8 s default is under `docker stop`'s 10 s grace period.
- `tests/health.test.js` (8 tests) and `tests/shutdown.test.js` (8 tests), plus 4 config tests and 1 logging test; 208 tests in all. All 16 health and shutdown tests passed 5 runs in a row. With the idle sweep disabled, 2 shutdown tests failed (exit 6010 ms after the last response; the in-flight test hit its 5 s timeout).
- Checked live: the real `server.js` against an in-memory MongoDB, health checks return the bodies above, and `SIGTERM` (raised in-process) logged "Shutting down", "HTTP server closed", "Database connection closed", "Shutdown complete" within 7 ms and exited 0. The Atlas URI in `.env` didn't connect within 30 s from this machine, so the live check didn't use it.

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
- **CSP is the backstop for XSS.** Escaping output (`<%= %>`, `textContent`) is the first defence; if one place is missed, the browser still refuses to run an injected inline script. Inline code has to go for this to work, and this codebase already had none.
- **CORS is enforced by the browser, not the server.** A request from a disallowed origin still reaches the server; the browser just hides the response from the other site's script. It protects reading data, not sending requests (that's CSRF, phase 2).
- **Same-origin pages need no CORS at all.** The baseline's `origin: "*"` wasn't needed by our own pages; it only opened the door to other sites.
- **Browsers never apply CORS to WebSockets.** Any website can open a WebSocket to any server; the browser sends `Origin` and leaves the check to the server. Socket.IO's `cors` option only covers its HTTP polling transport, so `allowRequest` checks `Origin` for every transport. Today the JWT in `auth` already stops a stranger's socket, but once the token moves to a cookie (phase 2), the browser would attach it automatically and this check is what stops Cross-Site WebSocket Hijacking.
- **No `Origin` means not a browser page.** curl and Node clients can send any header anyway, so the origin check only protects browser users from other websites; authentication protects the server.
- **HSTS belongs to production.** It tells browsers to use HTTPS for the host for a year; on plain-http localhost it does nothing useful and can confuse other local apps.
- **Count failures, not attempts, on login.** `skipSuccessfulRequests` blocks password guessing while a whole office behind one IP can still log in.
- **`req.ip` depends on `trust proxy`.** Behind a proxy without it, every client has the proxy's IP and shares one limit, so one attacker locks everyone out. With it but *no* proxy, `X-Forwarded-For` is just a header anyone can fake for a fresh limit each request. The setting must match the real number of proxies; both cases are tested.
- **Where a middleware sits matters.** After CORS (preflights don't count), before body parsing (cheap rejection), after the health check (load balancers poll it constantly).
- **An in-memory limiter is per process.** Fine for one server; with N servers an attacker gets N× the attempts. Shared state (Redis) is a phase 5 topic, like the socket rooms in #1.
- **Rate limiting slows guessing, it doesn't stop it.** At 10 per 15 min per IP, a botnet with many IPs can still target one account; per-account lockout (phase 2) covers that, at the cost of letting an attacker lock a victim out.
- **Read-modify-save is a race.** Between reading the cart and saving it, another request can change it; whichever saves last wins, and the other change is lost without any error. Tests that send one request at a time never see it.
- **Mongoose `save()` hides how it writes.** Changing `item.quantity` saves `items.<index>.quantity` (by position), and assigning a filtered array rewrites the whole array and bumps `__v`, so concurrent saves either clobber each other or throw a VersionError (the 500s).
- **Put the condition in the filter.** `updateOne({ ..., quantity: { $lt: stock } }, { $inc: ... })` checks and writes in one atomic step on one document. `matchedCount === 0` means the condition didn't hold: no lock, no transaction needed.
- **`$elemMatch` + `items.$`** applies several conditions to the same array element and updates exactly that element.
- **Upsert on a unique field is the safe way to "create if missing".** Two parallel upserts may still collide; the unique index guarantees one document, and the loser's duplicate-key error means "already exists".
- **Separate "did it work" from "why not".** The fast path is one update; only on a miss do we read the cart to choose an error message.
- **Concurrency tests need real parallelism and many requests.** `Promise.all` of 20-50 requests reproduced every bug reliably; two requests often wouldn't.
- **In the browser, races come from tabs and devices, not double-clicks.** The buttons disable themselves while a request runs, so one tab never overlaps itself; two tabs or a phone and a laptop do.
- **Make concurrency deterministic in tests.** Clicking in several tabs only *sometimes* overlaps on the server. Holding the requests at a gate (`context.route`) and releasing them together makes the race happen on every run.
- **`route.continue()` resolves when the request is sent, not answered.** The first version read the cart too early and saw quantity 1; waiting for `request().response()` fixed it.
- **Prove a test can fail.** Running the browser test against the old code (all 6 fail) shows it actually detects the bugs; a test that has only ever passed proves little. It also exposed a bug not on the list: with 1 unit left, three simultaneous adds were all told "Product added to cart". Only the messages were checked; the overwriting saves most likely kept the quantity at the stock, silently losing two adds.
- **Write the failing test first, and see it fail for the right reason.** Before the fix, the socket test showed an evil origin getting as far as the JWT check over both WebSocket and polling.
- **Liveness and readiness are different questions with different reactions.** Not live: restart me. Not ready: send traffic elsewhere, but leave me running. Putting the database in liveness turns a database outage into every app server restarting in a loop.
- **Exiting on SIGTERM is the default, and it's wrong for a server.** Node exits at once, cutting off any request mid-way; the user sees a network error on a deploy that should be invisible.
- **`server.close()` stops new connections but waits for the open ones**, including keep-alive connections. Node 19+ closes the *idle* ones when `close()` is called, but one that was busy becomes idle after its response and then waits for `keepAliveTimeout` (5 s). Measured: the response came at 360 ms, `close()` finished at 6.4 s. `closeIdleConnections()` every 100 ms fixed it.
- **Always have a deadline.** A request that never finishes would block a deploy forever; after the timeout, `closeAllConnections()` and exit 1. Keep the timeout under the platform's own (`docker stop` 10 s, Kubernetes 30 s), or it gets SIGKILLed first and the logs never say why.
- **Exit exactly once.** The timeout, an error, a second signal and the normal path can all race to finish; one `finish(code)` guard handles it. A test caught the normal path still closing the database after the timeout had already exited.
- **Socket.IO disconnect reasons matter.** `io.close()` gives clients "transport close", after which the client library reconnects by itself; a server-side `socket.disconnect()` gives "io server disconnect", after which it doesn't.
- **Check that a test can fail.** Supertest sends `Connection: close` on every request, so the first "responses say Connection: close" test passed before any code existed. Sending `keep-alive` made it meaningful.
- **Windows has no real SIGTERM between processes**; `kill` terminates. Ctrl+C is a real SIGINT. A `-r` preload also runs in worker threads (pino-pretty's), which crashed the first live check.

## Open questions

- **Drain delay.** Readiness turns 503 and the server stops accepting in the same instant, so a load balancer that polls `/health/ready` never sees the 503 before connections are refused. Behind a balancer, keep serving for a few seconds while reporting 503 (or use a Kubernetes `preStop` sleep). Phase 7, zero-downtime deploys.
- **Readiness reads `readyState`, not a live ping.** A dead MongoDB is noticed at the driver's next heartbeat (about 10 s). A `ping` per check is more exact but costs a round trip every few seconds per instance.
