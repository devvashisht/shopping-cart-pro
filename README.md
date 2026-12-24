# Logout that really ends the login

**Week 3, step 5** of making this shopping cart production-ready. Fixes #7 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Logging out now cancels every copy of the login at once, on this device or on all devices.

## The problem

- Logout only deleted the browser's copy. A copied token kept working until it expired: in Chrome, it still got a 200 answer after logout.

## How it works

1. Each access token names the session it belongs to (`sid`).
2. Every request and every new live connection checks that this session still exists. A valid signature alone isn't enough.
3. Logout deletes the session, so all its tokens stop working at once.
4. `POST /api/auth/logout-all` and the "Logout all devices" link delete all of the user's sessions.

## What changed in the code

| File | Change |
|---|---|
| [utils/accessToken.js](utils/accessToken.js) | new: the only code that signs and checks tokens |
| [utils/sessions.js](utils/sessions.js) | checks and ends sessions |
| [middleware/authMiddleware.js](middleware/authMiddleware.js) | checks the session on every request |
| [controllers/authController.js](controllers/authController.js) | logout for one device and for all |
| [routes/authRoutes.js](routes/authRoutes.js) | new logout-all route |
| [socket.js](socket.js) | checks the session when connecting |
| [middleware/rateLimit.js](middleware/rateLimit.js) | logout-all doesn't count as a login attempt |
| [views/partials/header.ejs](views/partials/header.ejs) | the new link |
| [public/js/logout.js](public/js/logout.js) | handles both links |
| [tests/logout.test.js](tests/logout.test.js) | new: 12 tests |
| [e2e/session.js](e2e/session.js) | checks a copied token and a second browser |

Small changes also in: [config/env.js](config/env.js), [models/Session.js](models/Session.js), [tests/helpers/factory.js](tests/helpers/factory.js), [tests/pages.test.js](tests/pages.test.js), [tests/rateLimit.test.js](tests/rateLimit.test.js), [tests/refreshToken.test.js](tests/refreshToken.test.js), [tests/socket.test.js](tests/socket.test.js).

The key part, shortened:

```js
const [active, user] = await Promise.all([
    isSessionActive(sessionId, userId),
    User.findById(userId).select("_id name email role")
]);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-03-step-04...week-03-step-05)

## Benefits

- "Logout" means what users think it means.
- After losing a phone, a user can end its login from another device.
- A stolen token can be cancelled at any time.

## Proof

- 12 tests failed on the old code. 353 in all.
- In Chrome, a copied token got 200 after logout before, and gets 401 now.

## Limits

- Each request that needs a login makes one more small database query. Its cost wasn't measured.
- Live connections that are already open stay open. That is step 6.

## Try it

```
npm install
npx jest tests/logout.test.js
```

To watch it in Chrome, start the app with `npm run dev` (it needs a `.env`, see `.env.example`), then run `npm run test:e2e:session` in a second terminal.

There is also a [longer explanation with a diagram](docs/steps/week-03/step-05-real-logout.html). Download the file and open it in a browser.

---

Previous: [Short logins that renew themselves](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-04-refresh-token) · Next: [Live connections end with the login](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-06-socket-expiry)
