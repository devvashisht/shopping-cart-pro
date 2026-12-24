# Smaller responses and safe browser caching

**Week 2, step 4** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Responses are compressed, and browsers keep scripts and styles without asking again until those files really change.

## The problem

- The product page was about 33 KB, most of it repeated HTML.
- Browsers asked the server about every script and style on every page view.
- Nothing told browsers and proxies not to store private API answers.

## How it works

1. `compression` sends responses over 1 KB as brotli or gzip.
2. Pages link to `/css/style.css?v=<hash of the content>`. When the file changes, so does its address, and the browser fetches the new one.
3. A file requested with its current hash may be kept for a year. Pages are checked every time, and API answers are never stored.

## What changed in the code

| File | Change |
|---|---|
| [middleware/caching.js](middleware/caching.js) | new: who may store what, and for how long |
| [utils/assets.js](utils/assets.js) | new: builds the addresses with the hash |
| [app.js](app.js) | uses both, plus `compression` |
| [views/partials/header.ejs](views/partials/header.ejs) | links with `asset(...)` |
| [views/partials/footer.ejs](views/partials/footer.ejs) | links with `asset(...)` |
| [tests/caching.test.js](tests/caching.test.js) | new: 19 tests |

The product, cart, login and register views also link with `asset(...)`.

Small changes also in: [package.json](package.json), [tests/pages.test.js](tests/pages.test.js), [views/cart/index.ejs](views/cart/index.ejs), [views/login.ejs](views/login.ejs), [views/products/index.ejs](views/products/index.ejs), [views/register.ejs](views/register.ejs).

The key part, shortened:

```js
if (res.req.query.v === fileVersion(filePath)) {
    res.set("Cache-Control", "public, max-age=31536000, immutable");
}
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-02-step-03...week-02-step-04)

## Benefits

- Pages load faster, most of all on slow phones.
- After a release, nobody runs old scripts and nobody has to press Ctrl+F5.
- Carts and profiles aren't stored by browsers or proxies.

## Proof

- Measured with 24 similar sample products: the product page went from about 33 KB to 1.3 KB. Real products will shrink less.
- Going back to the product page: 5 requests for our files before, 0 now.
- 19 tests; 16 failed on the old code.

## Limits

- Socket.IO serves its own script, which the browser still checks on every page.

## Try it

```
npm install
npx jest tests/caching.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-02/step-04-compression-caching.html). Download the file and open it in a browser.

---

Previous: [Every route checks its input the same way](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-03-schema-validation) · Next: [Tests for live updates with real connections](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-05-socket-tests)
