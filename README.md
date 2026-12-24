# Every route checks its input the same way

**Week 2, step 3** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Each route that takes input now has a schema describing what is valid. Wrong input gets a clear 400 answer and never reaches the route's own code.

## The problem

- Every controller had its own hand-written checks, and a new route was only as safe as its author's memory.
- Broken JSON, a body that was too large and a broken URL all answered 500, as if the server had a bug.
- **A login with broken JSON wrote the password to the log.**

## How it works

1. `validate(...)` runs before the controller and checks the URL and body with `zod`.
2. Valid values go into `req.valid`, already trimmed and with unknown fields removed. Controllers read only that.
3. Invalid input gets a 400 that lists every wrong field.
4. A new error handler gives unreadable requests the right status and never logs their content.

## What changed in the code

| File | Change |
|---|---|
| [middleware/validate.js](middleware/validate.js) | new: checks a request against schemas |
| [schemas/authSchemas.js](schemas/authSchemas.js) | new: register and login |
| [schemas/cartSchemas.js](schemas/cartSchemas.js) | new: cart changes |
| [schemas/productSchemas.js](schemas/productSchemas.js) | new: product ID |
| [schemas/common.js](schemas/common.js) | new: shared rules |
| [middleware/errorHandler.js](middleware/errorHandler.js) | new: right status codes, no request content in the log |
| [routes/cartRoutes.js](routes/cartRoutes.js) | uses `validate` |
| [routes/authRoutes.js](routes/authRoutes.js) | uses `validate` |
| [routes/productRoutes.js](routes/productRoutes.js) | uses `validate` |
| [controllers/cartController.js](controllers/cartController.js) | hand-written checks removed |
| [controllers/authController.js](controllers/authController.js) | hand-written checks removed |
| [tests/validation.test.js](tests/validation.test.js) | new: 15 tests |
| [tests/errorHandler.test.js](tests/errorHandler.test.js) | new: 7 tests |

Small changes also in: [app.js](app.js), [controllers/productController.js](controllers/productController.js), [tests/auth.test.js](tests/auth.test.js).

The key part, shortened:

```js
router.patch(
    "/items/:productId",
    validate({ params: cartItemParams, body: updateCartBody }),
    updateCartQuantity
);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-02-step-02...week-02-step-03)

## Benefits

- Protecting a new route takes one line.
- A form can mark every wrong field at once.
- A 500 means a real bug again.
- Passwords no longer reach the log this way.

## Proof

- 22 tests were written first; 15 failed on the old behaviour, including the one that looks for the password in the log.
- 246 tests in all.

## Limits

- The browser forms still show only the first problem.

## Try it

```
npm install
npx jest tests/validation.test.js tests/errorHandler.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-02/step-03-schema-validation.html). Download the file and open it in a browser.

---

Previous: [No database commands hidden in user input](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-02-nosql-injection) · Next: [Smaller responses and safe browser caching](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-04-compression-caching)
