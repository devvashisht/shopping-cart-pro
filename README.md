# Structured logs with an ID for every request

**Week 1, step 2** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Plain `console.log` text is replaced by structured log lines. Every request gets an ID that appears on all of its log lines and in the response.

## The problem

- There was no record of requests: who called what, the result, or how long it took.
- Errors were printed without the request they belonged to, so with many users at once you couldn't tell which one failed.
- Nothing stopped a careless log line from writing a login token to the logs.

## How it works

1. `pino` writes each log entry as JSON, so a log tool can filter and count by field. In development it prints readable coloured lines.
2. The first middleware gives each request an ID. It reuses an incoming `X-Request-Id` only if it is short and plain, because a value with a line break could fake a log line.
3. The ID goes back in the `X-Request-Id` response header, so a user can quote it when reporting a problem.
4. Tokens, cookies and passwords are hidden by the logger itself.

## What changed in the code

| File | Change |
|---|---|
| [utils/logger.js](utils/logger.js) | new: the logger and its list of hidden fields |
| [middleware/requestLogger.js](middleware/requestLogger.js) | new: request IDs and one line per request |
| [app.js](app.js) | runs the request logger first; errors are logged with the request ID |
| [socket.js](socket.js) | log lines carry the socket and user IDs |
| [server.js](server.js) | logs through `pino` |
| [config/db.js](config/db.js) | logs through `pino`, only the error's message |
| [config/env.js](config/env.js) | new `LOG_LEVEL` setting |
| [tests/logging.test.js](tests/logging.test.js) | new: 13 tests |

Small changes also in: [.env.example](.env.example), [package.json](package.json), [tests/config.test.js](tests/config.test.js).

The key part, shortened:

```js
genReqId(req, res) {
    const id = resolveRequestId(req.headers["x-request-id"]);
    res.setHeader("X-Request-Id", id);
    return id;
},
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-01-step-01...week-01-step-02)

## Benefits

- One ID leads from a user's report to everything that happened in that request.
- Server errors, client mistakes and normal requests have different log levels, so alerts can watch for real failures.
- Secrets stay out of the logs even if someone logs too much.

## Proof

- 13 tests cover the IDs, unsafe IDs, log levels and hidden secrets.
- The first version logged `GET /` instead of `GET /api/cart`. A test now guards that, and it fails when the bug is put back.

## Limits

- Logs only go to the terminal. Collecting them in one place comes later.

## Try it

```
npm install
npx jest tests/logging.test.js
```

---

Previous: [Check the settings before the server starts](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-01-config) · Next: [Security headers and a list of allowed origins](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-03-security-headers)
