# Security headers and a list of allowed origins

**Week 1, step 3** of making this shopping cart production-ready. Fixes #9 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Every response now carries headers that tell the browser what our pages may do, and only websites on a list may read our API or open a live connection from a browser.

## The problem

- Without a Content-Security-Policy, one missed escape anywhere would let an injected script run and steal the login token.
- Live connections accepted pages from any website (`origin: "*"`).
- Our pages could be shown inside another site's frame to trick users into clicking.

## How it works

1. `helmet` sends the headers. The Content-Security-Policy allows scripts and styles only from our own server, so the browser refuses injected inline scripts.
2. `cors` lets only the origins in `CORS_ORIGINS` read our responses. The list is empty by default, because our own pages don't need it.
3. Browsers don't apply CORS to WebSockets, so the socket server checks the `Origin` header itself.

## What changed in the code

| File | Change |
|---|---|
| [middleware/security.js](middleware/security.js) | new: headers and CORS |
| [utils/origin.js](utils/origin.js) | new: the rule for which origins are allowed |
| [socket.js](socket.js) | refuses live connections from other sites |
| [app.js](app.js) | runs both right after the request logger |
| [config/env.js](config/env.js) | new `CORS_ORIGINS` setting |
| [tests/security.test.js](tests/security.test.js) | new: 19 tests |

Small changes also in: [.env.example](.env.example), [package.json](package.json), [tests/config.test.js](tests/config.test.js), [tests/setupEnv.js](tests/setupEnv.js).

The key part, shortened:

```js
directives: {
    "default-src": ["'self'"],
    "script-src": ["'self'"],
    "style-src": ["'self'"],
    "connect-src": ["'self'"],
    "frame-ancestors": ["'none'"],
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-01-step-02...week-01-step-03)

## Benefits

- If an attacker manages to inject a script, the browser still refuses to run it.
- Another website can't open a live connection in a visitor's name.
- Nobody can frame our pages.

## Proof

- 19 tests cover headers, allowed and refused origins, and real socket clients.
- Before the fix, a test showed a foreign origin getting as far as the token check.
- Checked in Chrome: no page breaks the policy.

## Limits

- CORS stops other sites from reading answers, not from sending requests. That is closed in `week-03/step-03-csrf`.
- Any new outside host, such as a CDN, must be added to the policy.

## Try it

```
npm install
npx jest tests/security.test.js
```

---

Previous: [Structured logs with an ID for every request](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-02-logging) · Next: [Limits on requests and login attempts](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-04-rate-limiting)
