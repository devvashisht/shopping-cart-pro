# Cart changes that never get lost

**Week 1, step 5** of making this shopping cart production-ready. Fixes #2 and #3 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

When two tabs or devices change the same cart at the same moment, both changes now count.

## The problem

- Each request read the cart, changed it in JavaScript and saved it back. Two at once both read the old cart, and the second save overwrote the first.
- Measured on the old code: 50 adds at the same time left a quantity of **3 instead of 51**.
- Two first adds at once could answer with a 500 error.

## How it works

1. Every change is now one MongoDB `updateOne` that checks and changes in a single step.
2. The condition, such as "the quantity is below the stock", is in the filter. If it doesn't hold, nothing changes.
3. Only when nothing matched does the code read the cart, to choose the right error message.

## What changed in the code

| File | Change |
|---|---|
| [controllers/cartController.js](controllers/cartController.js) | every cart change rewritten as one conditional update |
| [utils/cartSummary.js](utils/cartSummary.js) | reads without saving; deleted products are removed with `$pull` |
| [tests/cartConcurrency.test.js](tests/cartConcurrency.test.js) | new: 10 tests with parallel requests |
| [e2e/cart-concurrency.js](e2e/cart-concurrency.js) | new: 6 situations in Chrome with several tabs |
| [package.json](package.json) | new `test:e2e:concurrency` script |

The key part, shortened:

```js
const increased = await Cart.updateOne(
    cartWithItem(userId, productId, { quantity: { $lte: stock - quantity } }),
    { $inc: { "items.$.quantity": quantity } }
);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-01-step-04...week-01-step-05)

## Benefits

- No lost items and no random 500 errors when people use two tabs or devices.
- The stock limit holds even when many requests arrive together.
- No locks or transactions are needed.

## Proof

- The 10 tests were written first: 8 failed on the old code.
- All 6 Chrome situations failed on the old code and pass now.

## Limits

- Stock is checked but not reserved. Two customers can still have the last unit in their carts.

## Try it

```
npm install
npx jest tests/cartConcurrency.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-01/step-05-atomic-cart.html). Download the file and open it in a browser.

---

Previous: [Limits on requests and login attempts](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-04-rate-limiting) · Next: [Clean shutdown and health checks](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-06-graceful-shutdown)
