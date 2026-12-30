# Admins run the shop from a page, not the database

**Week 4, step 5** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

An admin can add, edit and delete products on `/admin/products`. The server checks the role on every request. A script on the server decides who is an admin.

## The problem

- Products could only be changed in the database, or with a script that deletes all of them first.
- The `admin` role existed, but nobody could get it.
- Nothing would have noticed a new route that forgot to check who is calling.

## How it works

1. `node makeAdmin.js you@example.com` makes an existing user an admin, and `--remove` takes the role away. It refuses an address that isn't confirmed, because anyone can register any address.
2. After the next login, the menu shows "Manage products". The page itself holds no data.
3. Every change goes to the API, which checks in this order: who is it (401), are they an admin (403), is the input right (400).
4. The role is read from the database each time, so losing it works at once.
5. An edit sends only the fields that were changed. A form that was open for a while can't undo what another admin saved since.
6. The audit log records who added, changed or deleted which product, and who became an admin.

## What changed in the code

| File | Change |
|---|---|
| [makeAdmin.js](makeAdmin.js) | new: gives and takes the admin role |
| [routes/productRoutes.js](routes/productRoutes.js) | new `POST`, `PATCH` and `DELETE` routes, for admins only |
| [controllers/productController.js](controllers/productController.js) | adds, edits and deletes products |
| [schemas/productSchemas.js](schemas/productSchemas.js) | the rules for each field |
| [views/admin/products.ejs](views/admin/products.ejs) | new: the page |
| [public/js/admin-products.js](public/js/admin-products.js) | new: its script |
| [public/js/session.js](public/js/session.js) | shows the menu link to admins |
| [models/AuditEvent.js](models/AuditEvent.js) | five new events, and the product they are about |
| [middleware/validate.js](middleware/validate.js) | a rule about all fields together keeps its own message |
| [tests/adminProducts.test.js](tests/adminProducts.test.js) | new: 62 tests |
| [tests/access.test.js](tests/access.test.js) | new: 21 tests: who may call each route, and no access to another user's data |
| [tests/makeAdmin.test.js](tests/makeAdmin.test.js) | new: 5 tests |
| [e2e/admin-products.js](e2e/admin-products.js) | new: the same in Chrome, with an admin and a customer |

Also the page route, the header, styles, `utils/audit.js`, the ESLint settings, and 5 new cases in existing tests.

The key part, shortened:

```js
const adminOnly = [authenticateUser, authorizeRoles("admin")];

router.patch("/:id", adminOnly, validate({ params: productParams, body: updateProductBody }), updateProduct);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-04-step-04...week-04-step-05)

## Benefits

- Prices and stock change in seconds, without the database password.
- Bad input is refused, also when someone calls the API directly.
- The audit log tells who last changed a product.
- A new route fails the tests until someone decides who may call it.

## Proof

- 73 new tests failed before the code existed, and the 5 for the script couldn't start.
- Ten safeguards were removed one at a time in a copy. The tests noticed nine; the test for the tenth was improved, and now notices it too.
- 562 tests in all, and seven browser tests.

## Limits

- The audit log doesn't hold the old and new values.
- An open cart page shows the old price until it is reloaded or the cart changes.
- If two admins change the same field, the last one wins.
- A cart can hold more than is left after the stock was lowered. Placing an order, in week 5, has to check again.
- Images are addresses on other sites; there is no upload.

## Try it

```
npm install
npx jest tests/adminProducts.test.js tests/access.test.js tests/makeAdmin.test.js
```

To watch it in Chrome, start the app with `npm run dev` (it needs a `.env`, see `.env.example`), then run `npm run test:e2e:admin` in a second terminal.

There is also a [longer explanation with a diagram](docs/steps/week-04/step-05-admin-products.html). Download the file and open it in a browser.

---

Previous: [A forgotten password no longer means a lost account](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-04-password-reset) · Next: [One registration can no longer stop the shop](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-06-security-review)
