# Week 3: Login sessions

> This README covers only what week 3 changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Week 3 puts the server in control of every login: page scripts can't read the login tokens, other websites can't use them, a stolen access token expires within 15 minutes, and logging out ends the login at once.

Each step has its own branch, with a README that explains only that change.

| Step | What it does | Fixes |
|---|---|---|
| 1 | [Package updates without known vulnerabilities in the app](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-01-package-updates) |  |
| 2 | [The login token moves to a cookie scripts can't read](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-02-httponly-cookie) | #6 |
| 3 | [CSRF protection](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-03-csrf) |  |
| 4 | [Short logins that renew themselves](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-04-refresh-token) |  |
| 5 | [Logout that really ends the login](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-05-real-logout) | #7 |
| 6 | [Live connections end with the login](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-06-socket-expiry) | #5 |

## Benefits

- **Package updates without known vulnerabilities in the app:** The running app has no known vulnerable packages at the time of this step.
- **The login token moves to a cookie scripts can't read:** An injected script can't take the login away and use it elsewhere.
- **CSRF protection:** A harmful website can't use a visitor's login.
- **Short logins that renew themselves:** A stolen short token is useful for minutes, not an hour.
- **Logout that really ends the login:** "Logout" means what users think it means.
- **Live connections end with the login:** After a logout, nobody goes on watching the cart.

[See every line changed in week 3](https://github.com/devvashisht/shopping-cart-pro/compare/week-02...week-03) · [Detailed notes for the week](docs/weeks/week-03-sessions.md)
