# No database commands hidden in user input

**Week 2, step 2** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

A login form can be sent an object instead of text. MongoDB may read that object as a command. This step proves that the app refuses it, and adds two more layers of protection.

## The problem

- `{ "email": { "$regex": "." } }` matches every email address when a query trusts it. This is NoSQL operator injection.
- The existing routes were already safe, but only thanks to checks that nobody had explained or tested.
- Form posts were a second way in: `email[$regex]=.` was turned into the same object.

## How it works

1. Tests send such objects to every route that takes input.
2. Form bodies stay flat (`extended: false`), so brackets no longer create objects.
3. `mongoose.sanitizeFilter` wraps the email lookups in login and register. If a check is ever removed, the object becomes a harmless value.

## What changed in the code

| File | Change |
|---|---|
| [tests/nosqlInjection.test.js](tests/nosqlInjection.test.js) | new: 16 tests |
| [controllers/authController.js](controllers/authController.js) | `sanitizeFilter` on both email lookups |
| [app.js](app.js) | form bodies stay flat |

The key part, shortened:

```js
const existingUser = await User.findOne(
    mongoose.sanitizeFilter({ email: normalizedEmail })
);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-02-step-01...week-02-step-02)

## Benefits

- Safety that was there by luck is now tested.
- The form path is closed too.
- A future mistake leads to an error, not to someone else's account.

## Proof

- Login was temporarily replaced by a vulnerable version. The attacks then logged in as a user, and the tests caught it.
- With `sanitizeFilter` on that vulnerable version, none of the attacks logged in.

## Limits

- `sanitizeFilter` can't be switched on for the whole app: it also breaks the cart's own queries.

## Try it

```
npm install
npx jest tests/nosqlInjection.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-02/step-02-nosql-injection.html). Download the file and open it in a browser.

---

Previous: [ESLint finds bugs, Prettier sets the style](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-01-lint-format) · Next: [Every route checks its input the same way](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-03-schema-validation)
