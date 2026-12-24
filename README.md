# CSRF protection

**Week 3, step 3** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Other websites can no longer change a user's cart or log them out behind their back. The server refuses every change that doesn't come from our own pages.

## The problem

- The browser adds our login cookie to a request by itself, even when **another website's page** sends it. This attack is called CSRF, cross-site request forgery.
- The attack was real. On the previous step's code, in Chrome, a page on another port put a product in a logged-in user's cart.
- The cookie's `SameSite=Strict` setting didn't stop it, because browsers treat other ports and subdomains of the same domain as the same site.

## How it works

1. Browsers add an `Origin` header to every request that can change something. It names the website that sent it, and page scripts can't fake it.
2. `refuseOtherSites` compares it with our own address and the `CORS_ORIGINS` list.
3. No match: the answer is 403 and a warning goes to the log.
4. No `Origin` at all means the client isn't a browser page (curl, a mobile app). It passes, because no browser is adding a cookie for it.
5. GET, HEAD and OPTIONS pass, because they must never change anything.
6. The check runs for every route, so new routes are covered. It also runs before the login limits, so another site can't use up a visitor's attempts.

## What changed in the code

| File | Change |
|---|---|
| [middleware/csrf.js](middleware/csrf.js) | new: `refuseOtherSites`, the check itself |
| [app.js](app.js) | runs it for every route, before the rate limits |
| [tests/csrf.test.js](tests/csrf.test.js) | new: 20 tests |
| [e2e/csrf.js](e2e/csrf.js) | new: tries the attack in Chrome from a second website |
| [package.json](package.json) | new `test:e2e:csrf` script |

The key part, shortened:

```js
function refuseOtherSites(req, res, next) {
    if (SAFE_METHODS.includes(req.method)) {
        return next();
    }

    const origin = req.headers.origin;

    if (isOriginAllowed(origin, { host: req.host, allowlist: config.corsOrigins })) {
        return next();
    }

    req.log.warn({ origin }, "Request from another site refused");

    res.status(403).json({
        success: false,
        message: "Requests from other sites are not allowed"
    });
}
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-03-step-02...week-03-step-03)

## Benefits

- A harmful website can't use a visitor's login.
- It is one small check with no secret tokens to put in every form.
- It reuses the rule that already protects live connections, so there is one place to change it.

## Proof

- The tests were written first; 14 of 20 failed on the old code. 318 in all.
- The Chrome attack worked before this step and is refused now, while our own pages still work.

## Limits

- Behind a proxy that changes the `Host` header, every change gets 403 until `TRUST_PROXY` or `CORS_ORIGINS` is set.
- A plain HTML form on our own pages would be refused too. Ours send with `fetch`.

## Try it

```
npm install
npx jest tests/csrf.test.js
```

To watch it in Chrome, start the app with `npm run dev` (it needs a `.env`, see `.env.example`), then run `npm run test:e2e:csrf` in a second terminal.

There is also a [longer explanation with a diagram](docs/steps/week-03/step-03-csrf.html). Download the file and open it in a browser.

---

Previous: [The login token moves to a cookie scripts can't read](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-02-httponly-cookie) · Next: [Short logins that renew themselves](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-04-refresh-token)
