# Clean shutdown and health checks

**Week 1, step 6** of making this shopping cart production-ready. Fixes #11 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

When the server is told to stop, it finishes the requests it is working on first. Two new addresses tell the platform whether the app is alive and whether it can take traffic.

## The problem

- On a stop signal, Node exits at once and cuts off requests halfway.
- The only health check said "running" even when the database was down, so users would still be sent to a broken server.

## How it works

1. On `SIGTERM` or `SIGINT` the server stops taking new connections, finishes open requests, closes the database and exits with code 0.
2. If that takes longer than 8 seconds, it cuts what is left and exits with code 1, so a stuck request can't block a release.
3. `/health/live` answers whether the process works. If not, restart it.
4. `/health/ready` answers whether it can serve users. If not, send traffic elsewhere.

## What changed in the code

| File | Change |
|---|---|
| [utils/shutdown.js](utils/shutdown.js) | new: the shutdown steps and the time limit |
| [routes/healthRoutes.js](routes/healthRoutes.js) | new: `/health/live` and `/health/ready` |
| [middleware/shutdown.js](middleware/shutdown.js) | new: asks clients to close connections while stopping |
| [server.js](server.js) | listens for the stop signals |
| [config/db.js](config/db.js) | can close the database connection |
| [middleware/requestLogger.js](middleware/requestLogger.js) | logs health checks only when they fail |
| [config/env.js](config/env.js) | new `SHUTDOWN_TIMEOUT_MS` setting |
| [tests/shutdown.test.js](tests/shutdown.test.js) | new: 8 tests on a real server |
| [tests/health.test.js](tests/health.test.js) | new: 8 tests |

Small changes also in: [.env.example](.env.example), [app.js](app.js), [tests/config.test.js](tests/config.test.js), [tests/logging.test.js](tests/logging.test.js).

The key part, shortened:

```js
forceTimer = setTimeout(() => {
    logger.error({ timeoutMs }, "Shutdown timed out, closing the remaining connections");
    server.closeAllConnections();
    finish(1);
}, timeoutMs);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-01-step-05...week-01-step-06)

## Benefits

- Releases and restarts don't break a customer's request.
- The app is ready for Docker and Kubernetes, which send these signals and call these checks.
- A server without its database gets no traffic instead of failing every request.

## Proof

- 16 new tests for health and shutdown, plus 5 for settings and logging; 208 in all.
- Without the cleanup of idle connections, the exit came 6 seconds late. A test guards that.

## Limits

- The server refuses connections at the same moment it reports "not ready". Behind a load balancer it should wait a few seconds; planned for phase 7.

## Try it

```
npm install
npx jest tests/shutdown.test.js tests/health.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-01/step-06-graceful-shutdown.html). Download the file and open it in a browser.

---

Previous: [Cart changes that never get lost](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-05-atomic-cart) · Next: [ESLint finds bugs, Prettier sets the style](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-01-lint-format)
