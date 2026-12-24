# Week 2: Validation and tooling

> This README covers only what week 2 changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Week 2 adds tools that check the code, one way to check all user input, faster pages, and tests for live updates.

Each step has its own branch, with a README that explains only that change.

| Step | What it does | Fixes |
|---|---|---|
| 1 | [ESLint finds bugs, Prettier sets the style](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-01-lint-format) |  |
| 2 | [No database commands hidden in user input](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-02-nosql-injection) |  |
| 3 | [Every route checks its input the same way](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-03-schema-validation) |  |
| 4 | [Smaller responses and safe browser caching](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-04-compression-caching) |  |
| 5 | [Tests for live updates with real connections](https://github.com/devvashisht/shopping-cart-pro/tree/week-02/step-05-socket-tests) |  |

## Benefits

- **ESLint finds bugs, Prettier sets the style:** Mistakes show up before the code runs.
- **No database commands hidden in user input:** Safety that was there by luck is now tested.
- **Every route checks its input the same way:** Protecting a new route takes one line.
- **Smaller responses and safe browser caching:** Pages load faster, most of all on slow phones.
- **Tests for live updates with real connections:** Sending one user's cart to everyone is a one-word mistake. A test now stops it.

[See every line changed in week 2](https://github.com/devvashisht/shopping-cart-pro/compare/week-01...week-02) · [Detailed notes for the week](docs/weeks/week-02-validation-and-tooling.md)
