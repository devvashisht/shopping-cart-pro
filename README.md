# Short logins that renew themselves

**Week 3, step 4** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

The token sent with every request now lasts 15 minutes instead of an hour. A second token renews it in the background, so users stay logged in for 7 days.

## The problem

- One token had to do two jobs. A long life is comfortable but gives a thief more time; a short life logs users out all the time.

## How it works

1. Login creates a session in MongoDB and sets a second cookie, the refresh token. It is only sent to `/api/auth`.
2. When the short token has expired, the page calls `POST /api/auth/refresh`, gets a new pair and repeats its request. The user notices nothing.
3. Each refresh token works once. If a used one comes back, a copy exists, and the session ends for everyone holding it.
4. Two tabs can renew at the same moment, so the previous token is still accepted for 10 seconds.
5. The database holds only a hash of the token, so reading the database isn't enough to log in.

## What changed in the code

| File | Change |
|---|---|
| [models/Session.js](models/Session.js) | new: one document per login |
| [utils/sessions.js](utils/sessions.js) | new: creates, renews and ends sessions |
| [utils/authCookie.js](utils/authCookie.js) | the second cookie |
| [controllers/authController.js](controllers/authController.js) | new refresh; logout ends the session |
| [routes/authRoutes.js](routes/authRoutes.js) | new refresh route |
| [middleware/rateLimit.js](middleware/rateLimit.js) | renewals don't count as login attempts |
| [config/env.js](config/env.js) | 15 minutes is the new default |
| [public/js/session.js](public/js/session.js) | `Session.fetch` renews and repeats a request |
| [public/js/cart-live.js](public/js/cart-live.js) | renews and reconnects |
| [tests/refreshToken.test.js](tests/refreshToken.test.js) | new: 19 tests |
| [e2e/session.js](e2e/session.js) | new: checks the renewal in Chrome |

Small changes also in: [.env.example](.env.example), [e2e/cart-flow.js](e2e/cart-flow.js), [package.json](package.json), [public/js/cart.js](public/js/cart.js), [public/js/products.js](public/js/products.js), [tests/config.test.js](tests/config.test.js), [tests/rateLimit.test.js](tests/rateLimit.test.js).

The key part, shortened:

```js
const rotated = await Session.findOneAndUpdate(
    { _id: id, tokenHash, expiresAt: { $gt: now } },
    { $set: { tokenHash: hash(secret), previousTokenHash: tokenHash, rotatedAt: now } }
).lean();
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-03-step-03...week-03-step-04)

## Benefits

- A stolen short token is useful for minutes, not an hour.
- Users type their password once a week, not once an hour.
- The theft of a refresh token is noticed when both copies are used.

## Proof

- 21 tests failed on the old code. 338 in all.
- Chrome renews on a click, on page load, in three tabs at once, and after a server error.

## Limits

- If the network loses the answer to a renewal, the user has to log in again.
- A `JWT_EXPIRES_IN` in your own `.env` overrides the new 15 minutes.

## Try it

```
npm install
npx jest tests/refreshToken.test.js
```

To watch it in Chrome, start the app with `npm run dev` (it needs a `.env`, see `.env.example`), then run `npm run test:e2e:session` in a second terminal.

There is also a [longer explanation with a diagram](docs/steps/week-03/step-04-refresh-token.html). Download the file and open it in a browser.

---

Previous: [CSRF protection](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-03-csrf) · Next: [Logout that really ends the login](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-05-real-logout)
