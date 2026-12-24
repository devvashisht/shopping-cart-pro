# Package updates without known vulnerabilities in the app

**Week 3, step 1** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

The packages are updated, so `npm audit` no longer reports any known vulnerability in what the running app installs.

## The problem

- `npm audit` listed 25 findings, 3 of them critical.
- `socket.io-client` and `ws` were installed in production although the app itself doesn't use them.

## How it works

1. Each finding was traced to where it is used. The critical ones were only in the test database tool.
2. `mongoose` and `mongodb-memory-server` were updated.
3. `socket.io-client` became a development package and `ws` was removed.
4. MongoDB gets more time to start in the tests, because a new download can be slow the first time.

## What changed in the code

| File | Change |
|---|---|
| [package.json](package.json) | updated versions; one package moved, one removed |
| [package-lock.json](package-lock.json) | the exact versions |
| [tests/globalSetup.js](tests/globalSetup.js) | 60 seconds for the test database to start |
| [docs/weeks/week-03-sessions.md](docs/weeks/week-03-sessions.md) | new: the plan for week 3 |

The key part, shortened:

```js
const mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-02...week-03-step-01)

## Benefits

- The running app has no known vulnerable packages at the time of this step.
- Production installs less code.
- The rest of week 3 is built and tested on current packages.

## Proof

- `npm audit --omit=dev`: 4 findings before, **0** after. Everything included: 25 before, 19 after, all moderate.
- All 278 tests and both browser tests pass, and the server starts from an install without development packages.

## Limits

- The 19 left are under Jest and nodemon. npm's only fix is to downgrade both, so don't use `npm audit fix --force`.

## Try it

```
npm install
npm audit --omit=dev
npm test
```

There is also a [longer explanation with a diagram](docs/steps/week-03/step-01-package-updates.html). Download the file and open it in a browser.

---

Previous: [Tests for live updates with real connections](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-05-socket-tests) · Next: [The login token moves to a cookie scripts can't read](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-02-httponly-cookie)
