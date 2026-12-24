# Tests for live updates with real connections

**Week 2, step 5** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Live cart updates already worked. This step adds tests that prove it with real connections, including that one user never sees another user's cart. No app code changed.

## The problem

- The existing test used a fake: it checked that a message was sent, not that anyone received it.
- Nothing checked that a second user stays out.

## How it works

1. The tests start a real server and connect real Socket.IO clients. Each client acts as one browser tab.
2. They check every kind of cart change, in every tab, over both of Socket.IO's transports.
3. To prove that something did *not* arrive, a test triggers a later message and checks that it comes first. That is faster and safer than waiting.

## What changed in the code

| File | Change |
|---|---|
| [tests/socket.test.js](tests/socket.test.js) | new: 13 tests |

The key part, shortened:

```js
const outcome = await new Promise((resolve) => {
    socket.on("connect", () => resolve("connected"));
    socket.on("connect_error", (error) => resolve(error.message));
});
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-02-step-04...week-02-step-05)

## Benefits

- Sending one user's cart to everyone is a one-word mistake. A test now stops it.
- The live updates can be changed later, for example for several servers, with a safety net.
- They run in seconds and need no browser.

## Proof

- The feature worked, so all tests passed at once. To show they can fail, 7 bugs were put into copies of the code, one at a time. Every one was caught.
- 278 tests in all.

## Limits

- The tests cover one server. Several servers come in phase 5.

## Try it

```
npm install
npx jest tests/socket.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-02/step-05-socket-tests.html). Download the file and open it in a browser.

---

Previous: [Smaller responses and safe browser caching](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-04-compression-caching) · Next: [Package updates without known vulnerabilities in the app](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-01-package-updates)
