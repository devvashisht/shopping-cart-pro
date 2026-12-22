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

### 2. NoSQL operator injection

- `tests/nosqlInjection.test.js` (16 tests) was written first:
  - `$ne`, `$gt` and `$regex` objects as the email, password, name, productId, quantity and action, in JSON and as a form body
  - `$ne` as a route ID
  - two tests showing the attack itself on a trusting query, and what `mongoose.sanitizeFilter` does to it
- **The routes were already safe.** All 14 route tests passed on the existing code: the baseline's `typeof … === "string"` checks refuse operator objects with 400.
- **The tests can catch the bug.** With login temporarily replaced by the classic vulnerable `User.findOne({ email })`:
  - a `$regex` email and a `$gt: ""` email both logged in as a user (200)
  - so did the **form** body `email[$regex]=.`, because `express.urlencoded({ extended: true })` uses `qs`, which builds nested objects from brackets
  - an operator as the password gave 500 (`bcrypt.compare` throws on an object)
- Two defences added on top of the type checks:
  - `express.urlencoded({ extended: false })`: form bodies stay flat. With the vulnerable login, the form attack then got 401 instead of 200. No page posts a form; they all send JSON.
  - `mongoose.sanitizeFilter` on the email lookups in login and register, as a backstop. With the vulnerable login, every payload then gave 500 and none logged in.
- **Changed from the plan:** a global `mongoose.set("sanitizeFilter", true)` was tried and dropped. It also wraps the cart's own `$elemMatch`/`$lte`/`$ne` filters, and every add to cart failed with 500.
- 224 tests in all.

### 3. Schema validation per route

- `middleware/validate.js`: `validate({ params, query, body })` runs one zod schema per part. Valid input goes in `req.valid`; invalid input gets a 400 and the controller never runs.
- One shape for invalid input: `{ success, message, errors: [{ field, message }] }`. `message` is the first error, so the browser scripts didn't change.
- `schemas/` covers register, login, the three cart changes and `GET /api/products/:id`. The other routes take no input. The hand-written checks are gone from the controllers.
- Per-field messages replace "Name, email and password are required" and "Email and password are required". The other messages are the same.
- Register refuses passwords over 72 bytes. bcrypt ignores the rest, so two 73-character passwords differing only at the end both matched. Login has no length rule.
- **Two problems found outside the routes**, fixed in the new `middleware/errorHandler.js`:
  - Malformed JSON, a body over 100 KB and a URL like `/api/products/%zz` returned 500. They now return 400, 413 and 400.
  - **A malformed login wrote the password to the logs.** body-parser puts the raw body on its error, and the handler logged the whole error. The logger's redaction works by field name, so it can't see inside a string. Such errors now log only their status and type.
- Tests: `tests/validation.test.js` (15) and `tests/errorHandler.test.js` (7). Against the old behaviour 15 of the 22 failed. 246 tests in all, and both browser tests pass.
- **Alternatives not used:** calling `schema.parse` in each controller is easy to forget on a new route; Mongoose validation runs on save, after the input has already been used in a query.

## What I learned

- **A linter finds bugs, a formatter ends arguments.** ESLint asks "is this probably wrong?"; Prettier answers "how should it look?" with no options to debate. Letting both decide layout makes them fight, so `eslint-config-prettier` turns ESLint's style rules off.
- **Classic browser scripts share one global scope.** ESLint has to be told which globals exist (`io` from the Socket.IO client) and that these files aren't modules. The same applies to code passed to `page.evaluate` or `addInitScript`, which is written in a Node file but runs in the browser.
- **Keep reformatting in its own commit.** A diff that mixes 500 lines of layout with one real change hides the real change. `.git-blame-ignore-revs` stops `git blame` from naming the format commit as the author of every line.
- **Prove a mass change is cosmetic.** Comparing syntax trees before and after (ignoring positions) shows that nothing but layout moved; passing tests alone wouldn't cover the browser scripts.
- **Line endings on Windows:** with `core.autocrlf=true` the working copy is CRLF and the repo LF. `endOfLine: "auto"` stops Prettier from flagging every file.

- **JSON carries types, and MongoDB filters treat objects as operators.** `{ email: req.body.email }` is safe only if `email` is a string. `{ "$regex": "." }` matches every email; `{ "$gt": "" }` matches every non-empty one. bcrypt protected the password check here, but the attacker still gets in as any user whose password they guess, without knowing an email.
- **Form bodies can be objects too.** `extended: true` (the `qs` library) turns `email[$regex]=.` into a nested object. An API that only checks JSON would miss it.
- **`sanitizeFilter` turns operators into values, and that can still throw.** `{ $eq: { $regex: "." } }` can't be cast to a String path, so the query fails with a CastError. That's safe, but it's a 500, not a 400: type checks at the edge are still the real fix.
- **A global safety switch can break legitimate code.** Our own atomic cart updates rely on operators in filters. Defence in depth has to be placed where user input enters a query, not everywhere.
- **A test that passes on day one proves nothing until it's seen failing.** Swapping in a deliberately vulnerable login (and restoring it from a saved copy, not from git, which would have undone uncommitted work) showed which tests catch which attack.

- **Validate at the edge, then trust.** With one checkpoint before the controller, everything after it can assume clean types. Business rules that need the database (stock, "not in cart") aren't validation and stay in the controller.
- **Parse, don't just check.** zod returns a new object: trimmed, lowercased, defaults filled in, unknown fields dropped. Reading that, not `req.body`, means the checked value and the used value can't differ.
- **Rules for choosing a password aren't rules for using one.** A length rule on login would lock out anyone whose password predates it.
- **Middleware can fail before your routes do.** Body parsing and URL decoding throw on their own, so route validation can't cover them; the error handler must.
- **Redaction by field name misses secrets inside strings.** Don't log raw input at all.

## Open questions

- **Earlier logs may hold passwords** from malformed register or login requests, if log files were kept anywhere. This app only writes to the terminal.

- **`npm audit` reports 25 vulnerabilities** (3 critical in `mongodb`/`mongoose`, 2 high in `ws` via the Socket.IO client, the rest in dev tools such as Jest and nodemon). None come from the new lint tools. Upgrading is the phase 2 "npm audit, Dependabot" item; the critical ones may be worth pulling forward.
- **No pre-commit hook or CI yet**, so lint passing depends on remembering to run it. GitHub Actions comes in phase 7; a `husky` + `lint-staged` hook could come sooner.
