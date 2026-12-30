# One registration can no longer stop the shop

**Week 4, step 6** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

The whole app was checked against the OWASP Top 10, the best-known list of web risks. The result is in [docs/security.md](docs/security.md). The review found four problems, which are fixed here.

## The problem

- One 90 KB registration, without a login, stopped the whole server for 13.3 seconds. The pattern that checks emails gets very slow for long input, and Node runs all requests on one thread.
- With an `smtp://` address, the mail login and the password reset links were sent readable if the mail server offered no encryption.
- Production started with an `http://` address for the links in emails.
- Production answered on plain http, also when someone sent a password.

## How it works

1. An email can have 254 characters and a name 100. The length is checked first, and a failed check ends there, so the slow pattern never sees long input.
2. In production, an email is sent only over an encrypted connection.
3. The app needs a proxy in front that handles https. The proxy says how the visitor connected.
4. A page opened with http redirects to the shop's own https address, which comes from the settings and never from the request.
5. The API and every change are refused over http. Their passwords have already travelled readable, and a redirect would hide that.
6. With an unsafe setting, the server doesn't start and says why.
7. Dependabot proposes package updates every week, once a version is 7 days old. It starts when this is on `main`.

## What changed in the code

| File | Change |
|---|---|
| [schemas/authSchemas.js](schemas/authSchemas.js) | the longest email and name |
| [middleware/https.js](middleware/https.js) | new: redirects or refuses plain http in production |
| [app.js](app.js) | uses it, after the health checks |
| [config/env.js](config/env.js) | production needs an `https://` address and a proxy |
| [utils/mailer.js](utils/mailer.js) | insists on encryption in production |
| [.github/dependabot.yml](.github/dependabot.yml) | new: weekly package updates |
| [docs/security.md](docs/security.md) | new: the review, what is still open, and the rules for secrets |
| [tests/https.test.js](tests/https.test.js) | new: 14 tests |

Also 7 new cases in three test files, and a shutdown test that no longer depends on how busy the computer is.

The key part, shortened:

```js
email: email
    .max(MAX_EMAIL, { error: "Email is too long", abort: true }) // abort: don't run the pattern
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please enter a valid email")
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-04-step-05...week-04-step-06)

## Benefits

- A single request can't stop the shop through the registration form.
- Passwords and reset links are never accepted or sent readable in production.
- Unsafe settings show up at the start, not after a leak.
- What is still open is written down in one place.

## Proof

- 17 new or changed tests failed on the old code.
- The same 90 KB request is now refused after 39 ms, and another visitor waited 16 ms meanwhile (one run on one laptop).
- Ten safeguards were removed one at a time. The tests noticed nine, and a test was added for the tenth.
- 583 tests in all.
- Of the seven browser tests, `cart-concurrency` failed once while another ran beside it, then passed 6 of 6 alone. The cause is an older bug in the cart page, now #15 in the roadmap.

## Limits

- Successful registrations have no limit of their own, and each sends an email (#14). This must be solved before the shop goes live.
- No real proxy or certificate was used, only the header that a proxy sends.
- Live connections aren't checked for https.
- Dependabot alerts and secret scanning must be switched on in GitHub's settings.

## Try it

```
npm install
npx jest tests/https.test.js tests/validation.test.js tests/config.test.js tests/mailer.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-04/step-06-security-review.html). Download the file and open it in a browser.

---

Previous: [Admins run the shop from a page, not the database](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-05-admin-products)
