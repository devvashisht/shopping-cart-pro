# Week 3: Login sessions

Branch: `week-03-sessions`, with one branch per step (`week-03/step-NN-<slug>`) · Roadmap: phase 2, first half

## Goal

Make a login something the server controls:
- page scripts can't read the login tokens, so injected code can't steal them (#6)
- a stolen token stops working within minutes, and logout cancels it at once (#7)
- live connections end when the login does (#5)

## How login works today

- Login returns one JWT, valid for 1 hour. The browser keeps it in `localStorage`, where any script on the page can read it.
- Logout only deletes the browser's copy. A stolen copy works until it expires.
- A socket checks the token once, when it connects, and never again. It doesn't check that the user still exists.

## Plan

1. **Package updates.** Fix what `npm audit` reports, so the rest of the week is built and tested on current packages.
2. **Token in an `httpOnly` cookie** (fixes #6). Login sets the cookie, the browser sends it by itself, and the token leaves `localStorage` and the login response. API clients can still send `Authorization: Bearer`.
3. **CSRF protection.** The browser also sends cookies with requests that other sites trigger. Requests that change data must come from our own pages: check `Origin`, on top of `SameSite` cookies.
4. **Short access token, rotating refresh token.** The access token drops to 15 minutes. A second cookie holds a refresh token, sent only to `/api/auth`, which gets a new pair and works once. A `Session` document in MongoDB stores only its hash.
5. **Real logout** (fixes #7). Logout ends the session on the server, and the access token stops working at once. Also "log out on all devices".
6. **Socket expiry** (fixes #5). A socket is disconnected when its token expires or its session ends, and reconnects by itself after a refresh. A deleted user's token can't open one.

## Decisions

- **Both tokens go in cookies.** The usual alternative keeps the access token in a script variable. Our pages are separate HTML documents, so that variable would be lost on every click and each page would start with a refresh.
- **Cookie before refresh token, CSRF straight after the cookie.** Each step can then be run and seen on its own, and CSRF is covered before anything else depends on cookies.
- **CSRF by checking `Origin`, not with a token in each form.** Browsers send `Origin` on every `POST`, `PATCH` and `DELETE`, scripts can't fake it, and `utils/origin.js` already has the rule.
- **Sessions in MongoDB, not Redis, for now.** `authenticateUser` already reads the user from MongoDB on every request, so checking a session there costs one more small query. Redis comes in phase 5, when several servers share this data.

## Watch out for

- **Two tabs refreshing at once.** Both send the same refresh token, and the second looks like a stolen token being reused. Step 4 needs a short grace period, and a test with parallel requests.
- **`Secure` cookies need HTTPS.** They are switched on only in production, like HSTS.
- **`JWT_EXPIRES_IN` in an existing `.env`** overrides the new 15-minute default.
- **Both browser tests read or write `localStorage`**, so they change in step 2.
- **Everyone is logged out once** when step 2 goes live.

## Starting point: `npm audit`

25 findings: 3 critical, 2 high, 20 moderate. Without the development packages there are 4: 2 high and 2 moderate.

| Severity | Where | In the running app? |
|----------|-------|---------------------|
| 3 critical | `mongodb-memory-server` and the older `mongodb` 7.5.0 inside it | no, tests only |
| 2 high | `ws` 8.21.3 inside `socket.io-client` | no: our server uses `ws` 8.23.1, and browsers get their client from Socket.IO |
| 1 moderate | `mongoose` 9.12.3, because of its `mongodb` 7.8.0 | yes, but it only concerns OIDC logins to the database |
| 19 moderate | Jest, nodemon and packages under them | no, development only |

The week 2 note says the critical ones are in `mongodb`/`mongoose`. They are in the test database's copy of the driver, not the app's.

## What changed

### 1. Package updates

- `npm audit`: 25 findings → 19. For the running app (`npm audit --omit=dev`): 4 → **0**.

| Package | Before | After | Used by |
|---------|--------|-------|---------|
| `mongoose` | 9.12.3 | 9.13.6 | app |
| `mongodb` under `mongoose` | 7.8.0 | 7.9.1 | app |
| `mongodb-memory-server` | 11.4.0 | 12.1.0 | tests |
| `mongodb` under `mongodb-memory-server` | 7.5.0 | 7.10.1 | tests |
| `ws` under `socket.io-client` | 8.21.3 | 8.23.1 | tests |

- `socket.io-client` moved to the development packages: only the tests use it. `ws` was removed from `package.json`: no file requires it, and Socket.IO brings its own copy.
- The 19 left are moderate, all from `glob` and `minimatch` under Jest and nodemon. npm's only fix is to downgrade both. They need someone to feed hostile file patterns to our own tools, so they stay until Jest and nodemon update.
- The tests now run on MongoDB 8.3.16 instead of 8.2.6, the new default of `mongodb-memory-server`.
- `tests/globalSetup.js` allows 60 seconds for MongoDB to start. The first runs on the new version failed at the 10-second limit. A copy of the file that had never run took 15.7 seconds the first time and 1.4 the second. An attempt to show the old setup failing and the new one passing didn't reproduce the failure.
- Checked with all 278 tests, both browser tests, and a server started from an install without development packages.

### 2. Login token in an `httpOnly` cookie (fixes #6)

- `utils/authCookie.js` sets, deletes and reads the `access_token` cookie: `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` in production, and it expires with the token.
- Login sets the cookie and no longer returns the token. `authenticateUser` and `socket.js` accept the cookie, or a token the client sends itself, which wins.
- New `POST /api/auth/logout` deletes the cookie. **Moved up from step 5**, because a script can't delete an `httpOnly` cookie and the Logout link would have stopped working. Cancelling the token on the server stays in step 5.
- Browser scripts handle no token. `session.js` keeps only `user` in `localStorage`, to choose what the nav shows, and deletes a `token` left from before.
- `cookie` 0.7.2 is now a direct dependency (Express already installed it). Version 2 needs Node 22.
- Tests: `tests/authCookie.test.js` is new, and the socket tests connect with the cookie as browsers do. Written first; 24 failed on the old code. 298 tests in all.
- `e2e/cart-flow.js` checks in Chrome that the token is in none of `document.cookie`, `localStorage` or `sessionStorage`, and that logout deletes the cookie.
- **Limits:** a page on another site listed in `CORS_ORIGINS` can no longer log in to get a token. A logout in one tab reaches other tabs only at their next request.

### 3. CSRF protection

- `middleware/csrf.js` refuses every request that changes something (not GET, HEAD or OPTIONS) when its `Origin` is neither this server nor in `CORS_ORIGINS`: 403, plus a warning in the log. It uses the rule the sockets already had, `utils/origin.js`.
- It runs for every route, so new ones are covered, and before the rate limits, so another site's page can't use up a visitor's 10 login attempts.
- **The attack was real.** On step 2's code, a page on another port added a product to a logged-in user's cart in Chrome, although the cookie is `SameSite=Strict`.
- Tests: `tests/csrf.test.js` (20; 14 failed on the old code) and `e2e/csrf.js`, which runs the attack in Chrome and is part of `npm run test:e2e`. 318 tests in all.
- **Limits:**
  - Behind a proxy that rewrites `Host`, every change is refused until `TRUST_PROXY` or `CORS_ORIGINS` is set. This matters for Nginx in phase 5.
  - A plain HTML form on our own pages would be refused (checked in Chrome). Ours send with `fetch`.

### 4. Short access token, rotating refresh token

- The access token lasts 15 minutes instead of an hour. `POST /api/auth/refresh` swaps the refresh token for a new pair, and pages do that by themselves, so a user stays logged in for 7 days after typing the password. A refresh doesn't extend that.
- `models/Session.js` holds one document per login, with only the hash of its refresh token. MongoDB deletes it when it expires.
- Each refresh token works once. If a used one comes back, the session ends for both holders, with a warning in the log.
- Grace period: the previous token still gets an access token for 10 seconds, because two tabs can send the same one at once. It gets no new refresh token.
- In the browser, `Session.fetch` refreshes after a 401 and repeats the request. The socket does the same and reconnects.
- Refreshes don't count as login attempts. Otherwise a colleague's wrong passwords on the same network would log everyone out.
- **Moved up from step 5:** logout already deletes the session. Otherwise a copied refresh token would have survived logout for up to 7 days. Cancelling the access token at once, and "log out on all devices", stay in step 5.
- Tests: `tests/refreshToken.test.js` (19) and one more for the rate limit; 21 tests failed on the old code, counting the changed default. `e2e/session.js` checks renewal in Chrome and is part of `npm run test:e2e`. 338 tests in all.
- **Limits:**
  - If the network drops the answer to a refresh, the browser keeps a used token, and the next renewal logs the user out.
  - Theft is noticed only when both the thief and the user use the token.

### 5. Real logout, on one device or all (fixes #7)

- The access token now names its session (`sid`), and every request checks that the session still exists. Deleting the session at logout cancels all copies of its tokens at once.
- New `POST /api/auth/logout-all` and a "Logout all devices" link end every session of the user.
- Logout accepts either token, so it also works for API clients, which have no refresh cookie.
- `utils/accessToken.js` signs, checks and reads access tokens. That code was in three files.
- **Moved up from step 6:** a cancelled token can't open a live connection. Closing connections that are already open stays in step 6.
- Tests: `tests/logout.test.js` (12), two more for sockets and one for the rate limit; 12 tests failed on the old code. `e2e/session.js` checks a copied token and a second browser. 353 tests in all.
- **Corrected from step 4:** `e2e/session.js` demanded exactly one refresh when a page opens. If the socket is refused just after the page's refresh has finished, a second one follows. It is harmless, so the test now accepts one or two.
- **Cost:** one more small query per request that needs a login, at the same time as the one for the user. Not measured.

### 6. Live connections end with the login (fixes #5)

- The server closes a connection when its access token expires, at logout, at "Logout all devices", and when a used refresh token comes back. Each connection joins a room for its login, so the right ones can be found.
- Open pages renew the login and reconnect by themselves. If the login is over, they go to the login page without a click.
- A deleted user's token can't open a connection.
- The session is checked again after joining the room, because a logout during the handshake couldn't find the connection.
- Tests: 8 more in `tests/socket.test.js`; 7 failed on the old code. `e2e/session.js` checks an open tab and a second device. With real 4-second tokens, an idle tab in Chrome renewed 3 times in 13 seconds and still got live updates. 361 tests in all.
- **Not done:** rate limits for socket events. The server listens to no events from browsers yet, so it stays open on the roadmap.
- **Limit:** with several servers, a logout closes only the connections on its own server, until the Redis adapter in phase 5 (#1).

## What I learned

- **Read where a finding is, not only how severe it is.** All 3 critical ones were in a test tool. `npm audit --omit=dev` shows what the running app is exposed to.
- **`npm audit fix --force` can downgrade.** It may cross the version ranges in `package.json`, and here npm suggested older versions of Jest and nodemon.
- **`dependencies` or `devDependencies`?** Ask whether `npm start` needs it. Installing with `--omit=dev` in an empty folder and starting the server proves the answer.
- **The first run isn't like the others.** A new machine has cold caches and unscanned files, so a time limit that is generous on yours can fail there.

- **`httpOnly` limits theft, not misuse.** An injected script can still act as the user while the page is open, but it can't take the login away.
- **Hiding the token from scripts means the page can't check it either.** It keeps a hint for display and lets the server decide.
- **Moving a secret changes who can delete it.** With the cookie, logout needs the server.
- **With two ways to log in, decide which one wins.** Falling back from a bad header to the cookie would answer as someone else.

- **"Same site" is wider than "same origin".** An origin is scheme, host and port. A site is the scheme and the registered domain, so every subdomain and port belongs to it. `SameSite` cookies protect against other sites only.
- **CORS doesn't stop requests.** It stops other sites from reading answers. A form needs no permission to be sent.
- **Two safe settings can collide.** `Referrer-Policy: no-referrer` turns the `Origin` of a plain form into `null`.
- **Try the attack first.** It shows whether there is a hole, and later whether it is closed.

- **Two tokens solve what one can't.** A short life limits theft, a long life is comfortable. Splitting the jobs gives both.
- **Normal use can look like an attack.** Two tabs and a thief send the same bytes; only the timing differs.
- **A request can die with its page.** Leaving the page during a slow refresh lost the new cookie; with `keepalive: true` it was stored (measured in Chrome).
- **"Can't check" isn't "not allowed".** A 503 from the server must not log anyone out. Only a 401 does.

- **A signed token can't be taken back.** To cancel it, the server has to ask something that can change, here the session in the database.
- **A new database call is a new way to fail.** The first version of the socket check reported a database error as an invalid token, which could have logged users out.

- **A check at the door isn't enough for something that stays open.** Long-lived connections need an end that is tied to the login.
- **Node's timers have a limit.** A `setTimeout` of more than about 24.8 days fires at once.
- **Undo mocks after every test, not at the end of one.** A failing test never reaches its last line, and its mock leaks into the next tests.

## Open questions
