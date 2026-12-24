# Week 1: Production basics

> This README covers only what week 1 changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Week 1 makes the original shopping cart safe to run on one server: checked settings, useful logs, protection against common attacks, a cart that never loses changes, and a clean stop.

Each step has its own branch, with a README that explains only that change.

| Step | What it does | Fixes |
|---|---|---|
| 1 | [Check the settings before the server starts](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-01-config) |  |
| 2 | [Structured logs with an ID for every request](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-02-logging) |  |
| 3 | [Security headers and a list of allowed origins](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-03-security-headers) | #9 |
| 4 | [Limits on requests and login attempts](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-04-rate-limiting) | #8 |
| 5 | [Cart changes that never get lost](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-05-atomic-cart) | #2 and #3 |
| 6 | [Clean shutdown and health checks](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-06-graceful-shutdown) | #11 |

## Benefits

- **Check the settings before the server starts:** A wrong setting stops the release where you can see it, not at a customer's first login.
- **Structured logs with an ID for every request:** One ID leads from a user's report to everything that happened in that request.
- **Security headers and a list of allowed origins:** If an attacker manages to inject a script, the browser still refuses to run it.
- **Limits on requests and login attempts:** Guessing passwords from one address becomes far too slow to be useful.
- **Cart changes that never get lost:** No lost items and no random 500 errors when people use two tabs or devices.
- **Clean shutdown and health checks:** Releases and restarts don't break a customer's request.

[See every line changed in week 1](https://github.com/devvashisht/shopping-cart-pro/compare/baseline...week-01) · [Detailed notes for the week](docs/weeks/week-01-production-basics.md)
