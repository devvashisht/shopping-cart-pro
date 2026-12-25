# Live connections end with the login

**Week 3, step 6** of making this shopping cart production-ready. Fixes #5 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

The server closes a live connection when its login ends or its token expires. Pages with a valid login reconnect by themselves; the others go to the login page.

## The problem

- A live connection checked the login only when it opened. After a logout, it kept receiving cart updates.
- A deleted user's token could still open one.

## How it works

1. Each connection joins a room (a named group) for its login, so logout can find it and close it.
2. A timer closes the connection when its token expires.
3. The page then renews the login. If that works it reconnects, and if not it shows the login page.
4. The session is checked once more after joining the room, in case a logout happened while connecting.

## What changed in the code

| File | Change |
|---|---|
| [socket.js](socket.js) | rooms per login, the timer, and a check that the user exists |
| [controllers/authController.js](controllers/authController.js) | closes the connections of every login it ends |
| [utils/sessions.js](utils/sessions.js) | reports which session it ended |
| [utils/accessToken.js](utils/accessToken.js) | also returns when the token expires |
| [public/js/cart-live.js](public/js/cart-live.js) | renews and reconnects |
| [public/js/session.js](public/js/session.js) | remembers that this tab is logging out on purpose |
| [public/js/logout.js](public/js/logout.js) | uses that |
| [tests/socket.test.js](tests/socket.test.js) | 8 new tests |
| [e2e/session.js](e2e/session.js) | checks other open tabs and devices |

The key part, shortened:

```js
const expiry = setTimeout(
    () => socket.disconnect(true),
    Math.min(expiresAt - Date.now(), MAX_TIMER_MS)
);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-03-step-05...week-03-step-06)

## Benefits

- After a logout, nobody goes on watching the cart.
- Other open tabs and devices go to the login page without a click.
- Requests and live connections now follow the same login.

## Proof

- 8 new tests; 7 failed on the old code. 361 in all.
- In Chrome, with tokens that lasted 4 seconds, a tab left alone renewed 3 times and still showed another device's change live.

## Limits

- With several servers, a logout closes only the connections on its own server, until phase 5.

## Try it

```
npm install
npx jest tests/socket.test.js
```

To watch it in Chrome, start the app with `npm run dev` (it needs a `.env`, see `.env.example`), then run `npm run test:e2e:session` in a second terminal.

There is also a [longer explanation with a diagram](docs/steps/week-03/step-06-socket-expiry.html). Download the file and open it in a browser.

---

Previous: [Logout that really ends the login](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-05-real-logout) · Next: [A record of every login and logout](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-01-audit-log)
