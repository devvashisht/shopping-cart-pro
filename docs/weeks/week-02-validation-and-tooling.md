# Week 2: Validation and tooling

Branch: `week-02-validation-and-tooling`, with one branch per step (`week-02/step-NN-<slug>`) · Roadmap: phase 1 (the rest of it)

## Goal

Finish phase 1:
- a linter and formatter that check every later change
- every route validating its input against a schema, with NoSQL operator injection shown and closed
- compressed responses and static files the browser can cache

Also fill one testing gap: live socket events tested in Jest.

## Plan

1. ESLint + Prettier: `npm run lint` and `npm run format:check`, and fix what they find. This goes first, so every later step is checked.
2. NoSQL operator injection: tests first, showing that a JSON body like `{ "email": { "$gt": "" } }` reaches MongoDB as a query operator. Then close it, with Mongoose's `sanitizeFilter` as a global backstop.
3. Schema validation per route with `zod`: a `validate({ body, params, query })` middleware replacing the hand-written checks, with one 400 shape for every route.
4. `compression`, plus `Cache-Control` and `ETag` for static files; pages and the API stay uncached.
5. Socket event tests in Jest: `cart:updated` reaches every tab of the same user and never another user.

## What changed

### 1. ESLint + Prettier

- `eslint.config.js` (ESLint 10, flat config):
  - `eslint:recommended`, plus `eqeqeq`, `no-console` and `no-unused-vars` (arguments starting with `_` are allowed)
  - Node globals for the server, browser globals plus `io` for `public/js/` (classic scripts), Jest globals for `tests/`
  - `eslint-config-prettier` last, which switches off every style rule
- `.prettierrc.json` matches the existing style: 4 spaces (2 in JSON, as npm writes it), double quotes, semicolons, no trailing commas, 100 columns, `endOfLine: auto`. `.prettierignore` skips `docs/`, Markdown and `views/`, since EJS isn't HTML.
- Scripts: `npm run lint`, `npm run format`, `npm run format:check`.
- ESLint found 2 problems in the whole codebase:
  - `routes/cartRoutes.js` imported `authorizeRoles` without using it.
  - In `e2e/cart-concurrency.js`, the `addInitScript` callback uses `location`, which exists only in the page. It is now declared as a browser global there.
- Prettier reformatted 56 files, in a separate commit. The syntax trees of all 55 changed JS files match the previous commit, except that the quoted key `"Authorization"` became `Authorization` in two browser scripts, which is the same object. The commit is listed in `.git-blame-ignore-revs`.
- All 208 tests pass after each commit.

## What I learned

- **A linter finds bugs, a formatter ends arguments.** ESLint asks "is this probably wrong?"; Prettier answers "how should it look?" with no options to debate. Letting both decide layout makes them fight, so `eslint-config-prettier` turns ESLint's style rules off.
- **Classic browser scripts share one global scope.** ESLint has to be told which globals exist (`io` from the Socket.IO client) and that these files aren't modules. The same applies to code passed to `page.evaluate` or `addInitScript`, which is written in a Node file but runs in the browser.
- **Keep reformatting in its own commit.** A diff that mixes 500 lines of layout with one real change hides the real change. `.git-blame-ignore-revs` stops `git blame` from naming the format commit as the author of every line.
- **Prove a mass change is cosmetic.** Comparing syntax trees before and after (ignoring positions) shows that nothing but layout moved; passing tests alone wouldn't cover the browser scripts.
- **Line endings on Windows:** with `core.autocrlf=true` the working copy is CRLF and the repo LF. `endOfLine: "auto"` stops Prettier from flagging every file.

## Open questions

- **`npm audit` reports 25 vulnerabilities** (3 critical in `mongodb`/`mongoose`, 2 high in `ws` via the Socket.IO client, the rest in dev tools such as Jest and nodemon). None come from the new lint tools. Upgrading is the phase 2 "npm audit, Dependabot" item; the critical ones may be worth pulling forward.
- **No pre-commit hook or CI yet**, so lint passing depends on remembering to run it. GitHub Actions comes in phase 7; a `husky` + `lint-staged` hook could come sooner.
