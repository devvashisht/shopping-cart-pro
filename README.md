# ESLint finds bugs, Prettier sets the style

**Week 2, step 1** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Two tools now check every file: ESLint looks for likely mistakes, and Prettier gives all code the same layout.

## The problem

- Nothing pointed out unused imports, misspelt names or `==` used instead of `===`.
- The layout differed from file to file, which hides the real change when you compare versions.

## How it works

1. `npm run lint` runs ESLint. It knows which files run in Node, in the browser and in tests, because each has different built-in names.
2. `npm run format` rewrites the layout, and `npm run format:check` only reports.
3. ESLint's own style rules are switched off, so the two tools never disagree.
4. The big reformat is a separate commit, listed in `.git-blame-ignore-revs`, so `git blame` skips it.

## What changed in the code

| File | Change |
|---|---|
| [eslint.config.js](eslint.config.js) | new: the rules |
| [.prettierrc.json](.prettierrc.json) | new: the style |
| [.prettierignore](.prettierignore) | new: files Prettier skips |
| [.git-blame-ignore-revs](.git-blame-ignore-revs) | new: hides the reformat from `git blame` |
| [package.json](package.json) | new `lint`, `format` and `format:check` scripts |
| [routes/cartRoutes.js](routes/cartRoutes.js) | unused import removed |
| [e2e/cart-concurrency.js](e2e/cart-concurrency.js) | declares a browser name that ESLint didn't know |

56 files were also reformatted, with no change to what they do.

The key part, shortened:

```js
rules: {
    "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
    eqeqeq: ["error", "always"],
    "no-console": "error"
}
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-01...week-02-step-01)

## Benefits

- Mistakes show up before the code runs.
- Comparing versions shows only what really changed.
- Project rules, such as no `console.log` in app code, are now checked by a tool.

## Proof

- ESLint found 2 problems; both are fixed.
- The structure of all 55 reformatted JavaScript files was compared before and after: only the layout changed.
- All 208 tests pass.

## Limits

- Nothing runs the checks automatically yet. That comes with GitHub Actions in phase 7.

## Try it

```
npm install
npm run lint
npm run format:check
```

There is also a [longer explanation with a diagram](docs/steps/week-02/step-01-lint-format.html). Download the file and open it in a browser.

---

Previous: [Clean shutdown and health checks](https://github.com/devvashisht/shopping-cart-pro/tree/week-01/step-06-graceful-shutdown) · Next: [No database commands hidden in user input](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-02-nosql-injection)
