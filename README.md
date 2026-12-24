# Check the settings before the server starts

**Week 1, step 1** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

The app reads its settings (database address, login secret, port) from environment variables. This step checks all of them when the server starts, and stops with a clear message if one is missing or wrong.

## The problem

- Only two settings were checked, and only for being present.
- `PORT=abc` was accepted, then crashed later while starting to listen.
- `JWT_EXPIRES_IN=3600` looked like an hour, but `jsonwebtoken` reads a number without a unit as milliseconds, so logins ended after 3.6 seconds.
- A 6-character login secret was accepted in production.

## How it works

1. At startup, `parseEnv` compares every variable with a `zod` schema (a description of what valid values look like).
2. If anything is wrong, it lists every problem at once, and `server.js` exits with code 1.
3. If everything is right, the rest of the app gets one frozen `config` object and never reads `process.env` itself.

## What changed in the code

| File | Change |
|---|---|
| [config/env.js](config/env.js) | new: the schema and `parseEnv` |
| [config/index.js](config/index.js) | new: the checked config the whole app uses |
| [server.js](server.js) | prints the problems and exits |
| [config/db.js](config/db.js) | reads from `config` |
| [controllers/authController.js](controllers/authController.js) | reads from `config` |
| [middleware/authMiddleware.js](middleware/authMiddleware.js) | reads from `config` |
| [socket.js](socket.js) | reads from `config` |
| [tests/config.test.js](tests/config.test.js) | new: 12 tests |

Small changes also in: [.env.example](.env.example), [package.json](package.json), [tests/setupEnv.js](tests/setupEnv.js).

The key part, shortened:

```js
if (env.NODE_ENV === "production" && env.JWT_SECRET.length < 32) {
    ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "must be at least 32 characters in production"
    });
}
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/baseline...week-01-step-01)

## Benefits

- A wrong setting stops the release where you can see it, not at a customer's first login.
- All problems are listed together, so you fix them in one go.
- The message names the variable but never its value, so a secret can't end up in a log.

## Proof

- 12 tests cover defaults, wrong ports, wrong database addresses, missing units, short secrets, and that values never appear in the message.

## Limits

- It checks the format, not the truth: a well-formed database address can still point to a server that is down.

## Try it

```
npm install
npx jest tests/config.test.js
```

---

Next: [Structured logs with an ID for every request](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-02-logging)
