# The login token moves to a cookie scripts can't read

**Week 3, step 2** of making this shopping cart production-ready. Fixes #6 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

The login token used to be in `localStorage`, where any script on the page could copy it. It is now in an `httpOnly` cookie, which the browser sends by itself and hides from scripts.

## The problem

- One injected script could read the token and use the account from anywhere until the token expired.

## How it works

1. Login sets the `access_token` cookie and no longer returns the token.
2. The API and live connections read the cookie. Other clients can still send `Authorization: Bearer <token>`, which wins if both are there.
3. Scripts can't delete such a cookie, so logout became a request: `POST /api/auth/logout`.
4. The page keeps only the user's name and details, to choose what the menu shows.

## What changed in the code

| File | Change |
|---|---|
| [utils/authCookie.js](utils/authCookie.js) | new: sets, reads and deletes the cookie |
| [controllers/authController.js](controllers/authController.js) | login sets the cookie; new logout |
| [routes/authRoutes.js](routes/authRoutes.js) | new logout route |
| [middleware/authMiddleware.js](middleware/authMiddleware.js) | accepts the cookie or the header |
| [socket.js](socket.js) | accepts the cookie |
| [public/js/session.js](public/js/session.js) | handles no token any more |
| [public/js/auth.js](public/js/auth.js) | stores no token |
| [public/js/logout.js](public/js/logout.js) | asks the server to log out |
| [public/js/cart-live.js](public/js/cart-live.js) | connects with the cookie |
| [tests/authCookie.test.js](tests/authCookie.test.js) | new tests for the cookie |
| [e2e/cart-flow.js](e2e/cart-flow.js) | checks in Chrome that no script can read the token |

Small changes also in: [.gitignore](.gitignore), [e2e/cart-concurrency.js](e2e/cart-concurrency.js), [package.json](package.json), [public/js/cart.js](public/js/cart.js), [public/js/products.js](public/js/products.js), [tests/auth.test.js](tests/auth.test.js), [tests/socket.test.js](tests/socket.test.js).

The key part, shortened:

```js
const COOKIE_OPTIONS = {
    httpOnly: true,
    sameSite: "strict",
    secure: config.isProduction,
    path: "/"
};
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-03-step-01...week-03-step-02)

## Benefits

- An injected script can't take the login away and use it elsewhere.
- The page's own scripts got simpler: none of them handles a token.

## Proof

- The tests were written first; 24 failed on the old code. 298 in all.
- Checked in Chrome: the token is in none of `document.cookie`, `localStorage` or `sessionStorage`.

## Limits

- An injected script could still act as the user while the page is open.
- The browser now sends the login by itself, which needs protection against other sites. That is the next step.
- Logout doesn't cancel a copied token yet. That is step 5.

## Try it

```
npm install
npx jest tests/authCookie.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-03/step-02-httponly-cookie.html). Download the file and open it in a browser.

---

Previous: [Package updates without known vulnerabilities in the app](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-01-package-updates) · Next: [CSRF protection](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-03-csrf)
