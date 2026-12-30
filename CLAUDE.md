# CLAUDE.md

Shopping cart app: Express 5, MongoDB (Mongoose), JWT auth with bcrypt, EJS views, Socket.IO, CommonJS.

## Purpose of this repo

A learning project: the shopping cart from `c:\project\nodejsBasic\shopping-cart` (tag `baseline` here) is being made production-ready and distributed, one topic per week. Never edit the original in `nodejsBasic`; it is the reference.

- `ROADMAP.md` lists the phases, the checklist and the known problems in the baseline. Read it at the start of each session and tick items off as they are done.
- `docs/weeks/week-NN-<topic>.md` holds each week's goal, changes and what was learned. Read the latest one to see where things stand, and update it as work progresses.
- Branches: a week branch (`week-NN-<topic>`) and **one branch per step** (`week-NN/step-NN-<slug>`, started from the week branch). Commit each step on its own branch, tag its tip `week-NN-step-NN`, merge it into the week branch with `--no-ff`, and push the step branch, the week branch and the tag. Never delete step branches: they show what each step changed. At the end of the week, merge the week branch to `main` when tests pass, tag `week-NN`, and push; tag `phase-N` at the end of each phase.
- **Every step branch and week branch has its own `README.md`, about that branch's change only**: the problem, how it works, the changed files, benefits, proof and limits, in plain words. `main` keeps the README for the whole project. The branch README is one extra commit made **after** the branch was merged and tagged, and is never merged, so the project README stays intact. The tag stays on the step's code. Before continuing work on such a branch, start a new branch from the week branch instead.
- The user is learning: explain the why behind each change, prefer small steps they can run and observe, and add a test for each fix.
- **Show the changes before every commit or push.** In the message itself, not only in tool output, list every changed file with one line on why it changed, and show the changed content: the diff of an existing file, the full content of a new one (for docs, lockfiles and explainer pages, a summary and a link are enough). Then stop and wait for the user's approval. "Commit" said before the changes were shown isn't that approval, and anything changed after approval is shown again.
- Every finished step gets an explainer page, without being asked: when committing a step, use the `step-explainer` skill (`.claude/skills/step-explainer/SKILL.md`). It writes `docs/steps/week-NN/step-NN-<slug>.html` (what was expected and what was delivered, what changed, how it works, why it's useful, proof), publishes it as an artifact, adds a row to `docs/steps/README.md`, and commits it on the step branch with the step's code, then tags, merges and pushes as above.

## Commands

```
npm install
node seedProduct.js   # DESTRUCTIVE: deletes all products, then inserts 4 samples
node makeAdmin.js <email> [--remove]   # admin role; the email must be confirmed
npm run dev           # nodemon
npm start             # node
npm test              # Jest + Supertest API tests on an in-memory MongoDB
npm run test:e2e      # the seven browser tests below; needs the server running
npm run test:e2e:flow         # e2e/cart-flow.js only
npm run test:e2e:concurrency  # e2e/cart-concurrency.js only
npm run test:e2e:csrf         # e2e/csrf.js only
npm run test:e2e:session      # e2e/session.js only
npm run test:e2e:verify       # e2e/verify-email.js only
npm run test:e2e:reset        # e2e/password-reset.js only
npm run test:e2e:admin        # e2e/admin-products.js only
npm run lint          # ESLint: likely bugs (undefined names, unused vars, ==)
npm run format        # Prettier: rewrite files in the house style
npm run format:check  # Prettier: list files that aren't formatted (no changes)
```

Run these from this folder, since `dotenv` loads `.env` from the current working directory. Run `npm run lint` and `npm run format:check` before committing; both must pass.

`eslint.config.js` (flat config) gives Node globals to server code, browser globals plus `io` to `public/js/` (classic scripts), and Jest globals to `tests/`; `no-console` is an error except in `server.js`, `seedProduct.js`, `makeAdmin.js`, `e2e/`, `demo/` and Jest's global setup. `eslint-config-prettier` turns off ESLint's style rules, so the two never disagree. `.prettierrc.json`: 4 spaces (2 in JSON), double quotes, semicolons, no trailing commas, 100 columns, `endOfLine: auto` (Windows checkouts are CRLF). `.prettierignore` skips `docs/`, Markdown and `views/` (Prettier can't parse EJS). Formatting-only commits go in `.git-blame-ignore-revs`.

`npm test` never reads `.env`. `tests/globalSetup.js` starts one mongodb-memory-server for the run (60 s start limit, because a newly downloaded binary can start slowly the first time); each test file gets its own database through `tests/helpers/db.js` and is cleared after every test. `tests/setupEnv.js` sets a test `JWT_SECRET`, a placeholder `MONGO_URI` (never connected to), `CORS_ORIGINS=http://allowed.example` and very high rate limits (every Supertest request comes from 127.0.0.1); emails are saved in a temporary `MAIL_DIR` (`tests/helpers/mail.js` reads them and can make sending fail); `tests/rateLimit.test.js` builds its own limiters with small limits. `tests/helpers/factory.js` creates users (each with a `Session` and an access token for it) and products directly in the database; `signToken(userId)` without `sessionId` makes a token the server refuses. `tests/socket.test.js` runs `app` and `initSocket` on a real server with `socket.io-client`; to prove an event did *not* arrive, trigger a later one and check it comes first, never sleep. Work that goes on after the response is awaited with `backgroundWorkDone()`. A test file that doesn't connect to the database must only call routes that don't query it: each query waits 10 s for a connection. Jest only looks in `tests/`, so `e2e/` is not picked up.

The test helper passes `runtimeAdapters: { os }` to `mongoose.connect`. Without it, the MongoDB driver's dynamic `import("os")` fails under Jest and the handshake is rejected with "Missing required sub-document 'driver'". Keep it when changing the connection code.

`e2e/cart-flow.js` uses `playwright-core` to drive the installed Google Chrome (`channel: "chrome"`; no browser download). It registers a new `e2e-<timestamp>@example.com` user on every run, logs in, opens a second tab on `/cart`, adds the first in-stock product, then increases, decreases and removes it in the cart, checking that the second tab and the nav badge update live. It also checks that page scripts can't read the token, that a forged cookie sends the user to login, and that logout deletes the cookie. Set `HEADLESS=1` to hide the window, `SLOW_MO=<ms>` to change the delay between steps and `BASE_URL` to test another server. When it fails, it saves `e2e/failure.png`, which is gitignored.

`e2e/cart-concurrency.js` opens several tabs of one user (logged in by adding the cookie to the browser context, plus an init script that sets `user` in `localStorage`) and clicks in all of them at once: add in 2 tabs on an empty cart, add in 5 tabs, `+` in 2 cart tabs, the last unit of stock from 3 tabs, `×` and `−` in 2 tabs. A Playwright route "gate" holds the cart requests until every tab has sent one, then releases them together, so they reach the server at the same time on every run. It checks the tab messages, the badges and the cart via the API, and fails on any 5xx or browser error. Each scenario registers its own `e2e-conc-…@example.com` user and runs even if an earlier one failed. It uses the first product with stock ≥ 10. A full `npm run test:e2e` makes about 100 API requests, so repeated runs within 15 minutes can hit `RATE_LIMIT_API_MAX` (300); restart the server or raise it in `.env`.

`e2e/csrf.js` starts a small server on another port as "another site" (same-site to the browser, so the `SameSite=Strict` cookie is sent) and checks that its auto-submitted forms can't add to the cart or log the user out, while our own page can.

`e2e/session.js` deletes the `access_token` cookie, as the browser does when it expires, and checks that pages renew the login: on a click, on page load (the page and its socket usually share one refresh; a second is harmless), in three tabs held until all have sent the same refresh token, and after a 503 from `/refresh`. It also checks that a copied access token gets 401 after logout, that another open tab goes to login by itself while the tab that logged out shows no "expired" message, and that "Logout all devices" does the same to a second browser context.

`e2e/verify-email.js` registers in the browser, reads the link from the newest matching file in `MAIL_DIR` (so the server must run in this folder without `SMTP_URL`), and checks that opening it confirms nothing, the button does, and the token is never in an address sent to the server.

`e2e/password-reset.js` resets a password through the pages with two browser contexts logged in: the other one must go to login by itself, and the link must also work when the page remembers a user whose login has expired. `e2e/helpers/mail.js` finds the link in `MAIL_DIR` for the tests that need an email.

`e2e/admin-products.js` runs `makeAdmin.js` with the same `.env` as the server, so both use the same database. Its user is an admin for a moment, so it has a random password, and the `finally` block takes the role away and deletes the product.

## Environment

Copy `.env.example` to `.env`. Never print or commit `.env` values.

| Variable | Required | Default |
|----------|----------|---------|
| `MONGO_URI` | yes | |
| `JWT_SECRET` | yes | |
| `JWT_EXPIRES_IN` | no | `15m`; access token only |
| `PORT` | no | `3000` |
| `NODE_ENV` | no | `development` (`test`, `production`) |
| `LOG_LEVEL` | no | `info`; `silent` when `NODE_ENV=test` |
| `CORS_ORIGINS` | no | empty; comma-separated origins like `https://shop.example.com` |
| `TRUST_PROXY` | in production (1+) | `0`; number of proxies in front of the app (Express `trust proxy`) |
| `RATE_LIMIT_API_MAX` | no | `300` requests per IP per 15 min on `/api` |
| `RATE_LIMIT_AUTH_MAX` | no | `10` failed requests per IP per 15 min on `/api/auth` |
| `APP_URL` | in production | `http://localhost:<PORT>`; origin for links in emails and the https redirect; `https://` in production |
| `SMTP_URL` | in production | empty; `smtp://` or `smtps://` with login |
| `MAIL_FROM` | in production | `My Shopping Store <shop@localhost>` |
| `MAIL_DIR` | no | `mail` (in `.gitignore`); emails are saved here as text without `SMTP_URL` |
| `SHUTDOWN_TIMEOUT_MS` | no | `8000`; 1000-120000, how long a shutdown waits for requests in progress |

`config/env.js` validates these with `zod` (`PORT` 1-65535, `MONGO_URI` starts with `mongodb://` or `mongodb+srv://`, `JWT_EXPIRES_IN` needs a unit like `15m`, `JWT_SECRET` 32+ characters in production). Read settings from `require("./config")`, never `process.env`. `server.js` prints every problem and exits with code 1 when validation fails.

A reachable MongoDB is required; the server exits if the connection fails.

## Architecture

- `app.js` - Express app: middleware, views, route mounting, 404 and error handlers. Exported without listening or connecting to MongoDB, so tests can import it
- `socket.js` - `initSocket(httpServer)`: Socket.IO handshake (JWT, live session, existing user), `user:<id>` and `session:<id>` rooms, disconnect at the token's expiry, initial `cart:updated`
- `config/index.js` - the validated, frozen config (`parseEnv(process.env)` from `config/env.js`)
- `server.js` - entry point: loads `.env`, validates config, attaches Socket.IO and `app.set("io", io)`, registers `SIGTERM`/`SIGINT` handlers, connects to MongoDB, listens
- `utils/shutdown.js` - `createShutdown({ app, server, io, backgroundWorkDone, closeDatabase, logger, timeoutMs, exit })`: sets `app.set("shuttingDown", true)`, `io.close()` (disconnects sockets, then `server.close()`), closes idle keep-alive connections every 100 ms, waits for requests in progress, then for background work, closes the database, exits 0. Timeout or a second signal: `closeAllConnections()`, exit 1
- `routes/healthRoutes.js` - `/health/live` (process only, never the database) and `/health/ready` (503 when `mongoose.connection` isn't connected or `shuttingDown`); `Cache-Control: no-store`
- `middleware/shutdown.js` - `Connection: close` on responses while `shuttingDown`
- `config/db.js` - Mongoose connection
- `models/` - `User`, `Product`, `Cart` (one cart per user), `Session` (one per login; `_id` is a random UUID, TTL index on `expiresAt`), `AuditEvent` (TTL 90 days), `LoginAttempts` (one count per email that tried to log in; `_id` is an HMAC of the email), `EmailToken` (one per emailed link; `_id` is the token's SHA-256)
- `routes/`, `controllers/` - API; page routes in `routes/pageRoutes.js` query models directly
- `utils/logger.js` - the pino logger (pretty in development, JSON otherwise, secrets redacted); `createLogger` for tests
- `middleware/requestLogger.js` - pino-http, mounted first: request ID (`X-Request-Id`, reused if safe), one log line per request, `req.log`
- `middleware/security.js` - `helmet` (strict CSP; HSTS and `upgrade-insecure-requests` only in production) and `cors` (only `CORS_ORIGINS`), mounted right after the request logger
- `middleware/https.js` - `requireHttps`: in production, plain-http pages (GET, HEAD) get a 301 to `config.appUrl`, never to the request's host; `/api` and all changes get 403. Reads `req.secure`, so it needs `TRUST_PROXY`. Mounted after the health checks, which load balancers call over http. Sockets don't pass through it
- `middleware/csrf.js` - `refuseOtherSites`: 403 for any request except GET, HEAD and OPTIONS whose `Origin` isn't this server (`req.host`) or in `CORS_ORIGINS`; no `Origin` means not a browser, and passes. Mounted for every route, before the rate limits, so refused requests don't use up a visitor's login attempts
- `middleware/rateLimit.js` - `createApiLimiter` (all `/api` except `/api/health`) and `createAuthLimiter` (`/api/auth` except the routes that take a token, `NOT_GUESSABLE`; failed requests only); 429 with `{ success, message }`, `Retry-After` and `RateLimit` headers. Mounted before the body parsers. In-memory store
- `middleware/caching.js` - `Cache-Control`: `revalidate` (`no-cache`, the default for pages and errors), `neverStore` (`no-store`, all `/api`), and `staticFiles` (`express.static`; one year `immutable` only when `?v=` matches the file's current hash, otherwise `no-cache`). `compression()` is mounted just before them in `app.js`
- `utils/authCookie.js` - `setAuthCookie(res, token)`, `setRefreshCookie(res, token, expiresAt)`, `clearAuthCookies(res)`, `readAuthCookie(cookieHeader)` (used by `utils/accessToken.js` and `socket.js`), `readRefreshCookie(cookieHeader)`
- `utils/accessToken.js` - `signAccessToken(userId, sessionId)`, `verifyAccessToken(token)`, `readAccessToken(req)`: the only code that signs or verifies JWTs
- `utils/sessions.js` - `createSession(userId)`, `refreshSession(token)`, `isSessionActive(sessionId, userId)`, `endSession(refreshToken)`, `endSessionById(id)`, `endAllSessions(userId)`: the only code that touches `Session`. `endSession` and `endSessionById` return `{ sessionId, userId }` of the session they ended, or `undefined`; `refreshSession` returns `{ ended }` with the same when a reused token ended it
- `makeAdmin.js` - `changeRole(email, role)` and the command line around it: the only code that changes a role
- `utils/audit.js` - `recordEvent(req, action, userId, { product }?)`: the only code that writes `AuditEvent`. Never throws; a failed write is logged. A new action goes in `ACTIONS` in the model
- `utils/loginAttempts.js` - `startAttempt(email)` (counts one attempt, returns `{ allowed, last, retryAfterSeconds }`), `clearAttempts(email)`: the only code that touches `LoginAttempts`. 10 attempts, then a 15-minute lock
- `utils/mailer.js` - `sendMail({ to, subject, text })`: SMTP with `SMTP_URL`, otherwise a file in `MAIL_DIR`; throws if it fails. In production `requireTLS` refuses a server without encryption. `createMailer` for tests
- `utils/emailTokens.js` - `createEmailToken(userId, purpose, lifetimeMs)`, `takeEmailToken(token, purpose)` (returns the user ID once), `deleteEmailTokens(userId, purpose)`: the only code that touches `EmailToken`. A new purpose goes in the model's enum
- `controllers/emailController.js` - `sendVerificationEmail(req, user)` (never throws), confirming and resending
- `controllers/passwordController.js` - `forgotPassword`, `resetPassword`
- `utils/passwords.js` - `hashPassword(password)`, `checkPassword(password, hash)` (compares with `NOBODYS_HASH` without a hash): the only code that uses bcrypt
- `utils/background.js` - `runInBackground(log, name, task)` for work after the response (errors are logged), `backgroundWorkDone()` for the shutdown and tests. In memory: a crash loses it
- `utils/closeSockets.js` - `closeSockets(req, room)`
- `utils/assets.js` - `asset(url)` for views and `fileVersion(path)`: the first 12 hex characters of the content's SHA-256, re-read only when the file's time or size changes
- `middleware/validate.js` - `validate({ params, query, body })`: checks the request against zod schemas, puts the parsed values in `req.valid`, or answers 400 with `{ success, message, errors: [{ field, message }] }` (`message` is the first error). A schema's own rule about the whole body (`refine`) keeps its message
- `schemas/` - zod schemas for request input; `common.js` has `objectId(message)`, `productId` and `text(label)`
- `middleware/errorHandler.js` - mounted last: unreadable requests (malformed JSON, too large, bad URL encoding) get their own 4xx, everything else a 500
- `utils/origin.js` - `isOriginAllowed(origin, { host, allowlist })`: same origin, an allowlisted origin, or no `Origin` header; used by Socket.IO's `allowRequest` and `middleware/csrf.js`
- `utils/cartSummary.js` - `getCartSummary(userId)`: the cart shape every cart endpoint and socket event uses
- `middleware/authMiddleware.js` - `authenticateUser`, `authorizeRoles(...roles)`
- `views/` - EJS pages wrapped by `partials/header` and `partials/footer`
- `public/js/` - one browser script per feature; `cart-live.js` (loaded by the footer on every page) holds the socket
- `demo/` - standalone bcrypt and JWT examples, not used by the app

## Routes

| Method | Path | Auth |
|--------|------|------|
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | none |
| POST | `/api/auth/refresh` | `refresh_token` cookie |
| POST | `/api/auth/logout-all` | user |
| POST | `/api/auth/verify-email` | none; `{ token }` from the email |
| POST | `/api/auth/verify-email/resend` | user |
| POST | `/api/auth/forgot-password` | none; `{ email }` |
| POST | `/api/auth/reset-password` | none; `{ token, password }` |
| GET | `/api/users/profile` | user |
| GET | `/api/users/admin` | admin |
| GET | `/api/products`, `/api/products/:id` | none |
| POST | `/api/products` | admin; `{ name, image, price, stock, description? }` |
| PATCH | `/api/products/:id` | admin; any of these fields |
| DELETE | `/api/products/:id` | admin |
| GET | `/api/cart` | user |
| POST | `/api/cart/add` | user; `{ productId, quantity? }` |
| PATCH | `/api/cart/items/:productId` | user; `{ action: "increase" \| "decrease" }` |
| DELETE | `/api/cart/items/:productId` | user |

Pages: `/products`, `/cart`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/admin/products`. `/` redirects to `/products`. Health: `GET /health/live`, `GET /health/ready` (503 when not ready), and the original `GET /api/health`; all three are mounted before the rate limiters, and the request logger logs them only when they fail (as `warn`).

## Auth

- The user ID is stored in the JWT `sub` claim, signed and verified with HS256.
- Login puts the token in the `access_token` cookie (`httpOnly`, `SameSite=Strict`, `Secure` in production, expires with the token), never in the response body. `utils/authCookie.js` is the only place that knows the cookies' names and attributes.
- Login also creates a `Session` and sets the `refresh_token` cookie (`Path=/api/auth`, 7 days from login, never extended). The token is `<session id>.<secret>`; the database holds only the secret's SHA-256. `POST /api/auth/refresh` replaces it in one `findOneAndUpdate`, so it works once. The previous token within 10 s (another tab) gets an access token but no refresh token; any other wrong secret for a real session means a copy exists, and the session is deleted.
- The access token carries the session ID in `sid`. `authenticateUser` and the socket handshake check on every use that the session exists, so deleting a session cancels its tokens at once. A valid signature alone is never enough.
- `POST /api/auth/logout` deletes the session named by the refresh cookie or the access token, and both cookies. `POST /api/auth/logout-all` deletes all of the user's sessions. Both close the matching sockets with `closeSockets(req, room)`, and so does a refresh that finds a reused token. Any new code that ends a session must do the same.
- Login calls `startAttempt` before the password check: bcrypt is slow, so counting afterwards lets parallel guesses through. A lock never ends open sessions, because anyone who knows an email can cause one.
- Login must not reveal who has an account: an unknown email gets the same answers (401, then 429) and the same bcrypt work (`NOBODYS_HASH` in `utils/passwords.js`; if `BCRYPT_ROUNDS` changes, make a new one with it).
- `forgotPassword` answers before it looks for the user, and gives no error when the email can't be sent: both the answer and its time would tell who has an account.
- `resetPassword` saves the new password first and ends all sessions after that. `loginUser` creates its session first and then checks that the password hash is still the same. Keep both orders: together they stop a login with the old password that overlaps the reset. A "change password" feature must do the same.
- `User.emailVerifiedAt` is missing until the user confirms the address (also for users from before week 4). Never require it for login or the cart. `req.user` has it; pages get `emailVerified` in `user`.
- Links in emails: the host is `config.appUrl`, never `req.host` (an attacker sets it); the token goes after `#`, so it's in no server log; the page has a button that sends a POST, because mail scanners open links.
- Emails contain nothing a user typed, the name included: anyone can register a stranger's address and would write to them through us. Limit how often one user gets an email, with one atomic update (`verificationSentAt`, `resetSentAt`).
- Pass a recipient to nodemailer as `{ name: "", address }`, never as a string: a string is a list, and `x,victim@example.com` passes our email check.
- Every sensitive action calls `recordEvent` once it has happened. Never store passwords, tokens or typed input in an event, the email of a failed login included: people type their password there.
- In the socket handshake, only a bad token or an ended session may answer "Invalid or expired token": `cart-live.js` treats that message as a possible logout. A database error gets its own message.
- Other clients send `Authorization: Bearer <token>`, or `auth: { token }` for sockets. That wins over the cookie: if the header is present, the cookie is ignored. Sockets join the room `user:<id>`.

## Real-time updates

- After add, update or remove, the controller emits `cart:updated` with the cart summary to `user:<id>` through `req.app.get("io")`. Each socket also gets one `cart:updated` on connect.
- `cart-live.js` updates the nav badge `#cart-count` and re-dispatches the summary as a `window` `cart:updated` event; `cart.js` listens and calls `renderCart`. Page scripts load before the footer, so their listeners exist first.
- The server closes a socket (`io server disconnect`) when its access token expires or its login ends. Socket.IO's client doesn't reconnect after that reason, so `cart-live.js` refreshes and reconnects, or goes to login. `Session.isLoggingOut()` stops the tab that logs out from treating it as an expired session.
- After joining its rooms, a socket's session is checked a second time: a logout during the handshake couldn't find it.
- Browser scripts are classic scripts sharing one global scope, so keep new shared scripts inside an IIFE.
- The browser keeps only `user` in `localStorage`, a hint for what to show; scripts can't see the token. Never put a token in `localStorage`, a response body or a page.
- `public/js/session.js` is loaded by the header right after the nav, before page scripts. It shows `[data-auth="user"]` or `[data-auth="guest"]` nav items (with the name in `#nav-user-name`), and the `[data-auth="unverified"]` notice, and exposes `window.Session`: `start(user)`, `clear()`, `isLoggedIn()`, `emailConfirmed(userId)`, `loginsEnded(userId)`, `fetch(url, options)`, `refresh()`, `logOut(sendRequest)`, `isLoggingOut()` and `handleUnauthorized()`.
- Page scripts use `window.Session.fetch` for every request that needs a login, never plain `fetch`: on a 401 it refreshes (one shared request per page) and repeats the request once. Only a 401 from `/refresh` means logged out; other failures throw. `cart-live.js` does the same when the socket rejects the token.
- On a 401 that remains, they call `window.Session.handleUnauthorized()`. It clears the session and redirects to `/login?expired=1` (not on `GUEST_PAGES`: login, register and the pages opened from an email, which would lose their link), where `auth.js` shows "Your session has expired".
- `User.password` has `select: false`; use `.select("+password")` only to verify credentials.
- New users get the `customer` role. No route changes a role, only `makeAdmin.js`, which refuses an unconfirmed address: anyone can register any address.
- Routes for admins use `authenticateUser, authorizeRoles("admin")` before `validate`. The role comes from the database on every request; `user.role` in `localStorage` only shows the menu link (`[data-auth="admin"]`). Admin pages contain no data, because page routes don't check the login.
- Every new API route goes in the `ACCESS` list in `tests/access.test.js`, with who may call it.

## Conventions

- Controllers are `async (req, res, next)`, return `{ success, message?, data? }` (auth returns `user`), and pass unexpected errors to `next(error)`.
- Every route that takes input has a schema in `schemas/` and `validate(...)` before its controller (after `authenticateUser`, so a missing token is a 401 first). Controllers read only `req.valid.params`/`.query`/`.body`, never `req.body`, `req.params` or `req.query`. Checks that need the database (stock, not found) stay in the controller. The schema is also what stops operator injection: a JSON body can carry `{ "$ne": null }` or `{ "$regex": "." }`, which MongoDB reads as operators (NoSQL operator injection). `tests/nosqlInjection.test.js` covers every route; add cases for new ones.
- For a lookup built from user input, wrap the filter in `mongoose.sanitizeFilter(...)` as a backstop (login and register do). Never set it globally: it also wraps the cart's own `$elemMatch`/`$lte`/`$ne` filters, and every add to cart fails. Form bodies are parsed with `extended: false`, so `a[$ne]=1` stays a flat key.
- GET routes must never change anything: the CSRF check skips them.
- Pages send changes with `fetch`, never a plain HTML form: helmet's `Referrer-Policy: no-referrer` makes browsers send `Origin: null` for form posts, which the CSRF check refuses.
- Every `<form>` with a password or token still has `method="post"`, for when its script doesn't load: the default, GET, puts the fields in the page address and the server log.
- A schema for a `PATCH` has no `.default()`: zod fills it in for a missing field, which overwrites what is saved. The admin form sends only changed fields, so an old form can't undo another admin's change.
- Password rules (8 characters, 72 bytes) belong in `newPassword` (used by `registerBody` and `resetPasswordBody`) only. `loginBody` checks presence, so a rule change never locks out existing users.
- A schema field with a `regex` first gets `.max(n, { error, abort: true })`. zod runs the later checks even after a failed one, unless it has `abort`; without it, one 90 KB email kept the pattern busy for 13 seconds, blocking every request (ReDoS).
- `docs/security.md` maps the app to the OWASP Top 10, with the open points and the rules for secrets. Update it when a feature adds a kind of input, a role or an outside service.
- Express 5 leaves `req.body` undefined when no body is sent (`validate` treats it as `{}`), and `req.query` is a read-only getter, which is why results go in `req.valid`.
- Build dynamic DOM with `textContent` and `createElement`; use `<%= %>` in views.
- The CSP allows scripts, styles, `fetch` and sockets from this server only (images also from any `https:` URL). No inline `<script>`, `<style>`, `style="…"` or `onclick=`: put code in `public/js/` and styles in `public/css/style.css`. A new external host must be added to `middleware/security.js`.
- In views, link to files in `public/` with `<%= asset('/js/x.js') %>`, never a bare path: a bare path works but is revalidated on every page view. `asset` throws if the file doesn't exist.
- Log with `req.log` inside a request (it carries the request ID), `logger` from `utils/logger.js` elsewhere, and pass errors as `{ err }`, except errors from body-parser: they carry the raw request body (`err.body`), passwords included, so `errorHandler` logs only their status and type. No `console.*` in app code (only `seedProduct.js`, `makeAdmin.js` and the config error in `server.js`, which runs before the logger exists).
- Prices are in INR.
- Prettier owns the layout (4-space indentation, double quotes, semicolons); don't format by hand, run `npm run format`.
- Without `server.js`, `req.app.get("io")` is unset; controllers skip the emit in that case, so `app.js` works on its own.

## Gotchas

- All cart endpoints return `data: { items (with subtotal), totalItems, totalPrice }`; the cart page renders straight from the response.
- Cart changes are single conditional `Cart.updateOne` calls (`$inc` on `items.$` with an `$elemMatch` filter, `$push`, `$pull`, an upsert in `ensureCart`). Never load a cart, change it in JS and `save()` it: concurrent requests then lose updates or fail with a VersionError. When an update matches nothing, `cartItemProblem` reads the cart only to choose the error message. `tests/cartConcurrency.test.js` fires parallel requests to guard this.
- `getCartSummary` reads with `.lean()` and removes deleted products with `$pull`, never by saving the array.
- Stock is checked when adding or increasing, but never reserved or decremented.
- `getCartSummary` removes items whose product was deleted. Reseeding changes product IDs, so it empties existing carts this way.
- Socket.IO serves `/socket.io/socket.io.js` itself, before Express: `compression` and `middleware/caching.js` don't apply to it (it compresses its own client and sends `max-age=0` with an ETag).
- Browsers don't apply CORS to WebSockets, so Socket.IO checks `Origin` itself in `allowRequest`. Clients with no `Origin` (Node, tests) are allowed and still need a JWT.
- Behind a proxy that rewrites `Host`, every POST, PATCH and DELETE gets 403. Set `TRUST_PROXY` if the proxy sends `X-Forwarded-Host`, or list the public origin in `CORS_ORIGINS` (sockets need the latter).
- `server.close()` alone waits up to Node's 5 s `keepAliveTimeout` for a keep-alive connection that was busy when it was called; the 100 ms idle sweep in `utils/shutdown.js` avoids that, and `tests/shutdown.test.js` checks it.
- Windows can't send a real `SIGTERM` to another process (`kill` terminates it at once), and nodemon on Windows kills rather than signals. Ctrl+C in the terminal sends a real `SIGINT`. To script it, call `process.emit("SIGTERM")` inside the process; a `-r` preload also runs in pino-pretty's worker thread, so guard it with `isMainThread`.
- `socket.io-client` is a dev dependency, used only by the tests; browsers load the client from `/socket.io/socket.io.js`.
- `npm audit --omit=dev` should report 0. The full `npm audit` still lists 19 moderate findings under Jest and nodemon (`glob`, `minimatch`): npm's only fix is downgrading both, so don't run `npm audit fix --force`.
