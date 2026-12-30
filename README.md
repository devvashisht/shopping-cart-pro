# Shopping Cart

A shopping cart web app built with Node.js and Express. Users register and log in with JWT, browse products, add them to a cart stored in MongoDB, and change quantities or remove items. Every change to the cart is pushed over Socket.IO, so the cart total and the cart badge update live in all of the user's open tabs and devices.

## Features

- **Authentication:** registration and login with bcrypt-hashed passwords and a signed JWT. Cart API routes are protected by authentication middleware.
- **Product list:** each product shows its name, image, price, description and available stock. Each has an **Add to Cart** button, which is disabled when the product is out of stock.
- **Cart:** a table with Item, Quantity (− n +), Price and Actions (×) columns, and the total in the bottom-right corner.
- **Stock checks:** adding or increasing an item can't exceed the product's stock. Decreasing an item to 0 removes it.
- **Persistent carts:** one cart per user is stored in MongoDB, so the cart survives logouts and server restarts.
- **Real-time updates:** after any cart change, the server emits `cart:updated` to that user's private Socket.IO room. The cart page and the nav badge update without a reload.
- **Product management:** admins add, edit and delete products on `/admin/products`. The API checks the role on every request.
- **EJS frontend:** server-rendered pages with small browser scripts that call the JSON API.

## Tech stack

| Layer | Technology |
|-------|------------|
| Runtime | Node.js 20.19 or newer (CommonJS) |
| Web framework | Express 5 |
| Database | MongoDB with Mongoose 9 |
| Authentication | jsonwebtoken (HS256), bcrypt |
| Real-time | Socket.IO 4 |
| Views | EJS |
| API tests | Jest, Supertest, mongodb-memory-server |
| End-to-end test | playwright-core, driving the installed Google Chrome |
| Development | nodemon |

## Prerequisites

- Node.js 20.19 or newer, and npm
- A MongoDB database: a local `mongod` or a MongoDB Atlas cluster
- Google Chrome, only if you run the end-to-end test

## Getting started

Run every command from the `shopping-cart/` folder. The app loads `.env` from the current working directory.

### 1. Install dependencies

```bash
npm install
```

### 2. Create `.env`

Copy the example file and fill in your values:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `MONGO_URI` | yes | | MongoDB connection string, e.g. `mongodb://127.0.0.1:27017/shopping-cart` |
| `JWT_SECRET` | yes | | Long random string used to sign tokens |
| `JWT_EXPIRES_IN` | no | `15m` | How long an access token works, such as `15m` or `1h`. Pages renew it by themselves for 7 days after login |
| `PORT` | no | `3000` | HTTP port |
| `APP_URL` | in production | `http://localhost:PORT` | Where users reach the shop, for links in emails, such as `https://shop.example.com`. Must be `https://` in production |
| `TRUST_PROXY` | in production | `0` | Number of proxies in front of the app. Production needs at least 1, because the proxy handles https |
| `SMTP_URL` | in production | | Mail server with its login, such as `smtps://user:password@smtp.example.com`. Without it, emails are saved as text files in `mail/` |
| `MAIL_FROM` | in production | `My Shopping Store <shop@localhost>` | Sender of the emails |

In production the connection to the mail server must be encrypted: use `smtps://`, or `smtp://` with a server that offers STARTTLS.

One way to generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The server won't start without `MONGO_URI` and `JWT_SECRET`, and it exits if it can't connect to MongoDB. Never commit `.env`; [docs/security.md](docs/security.md) has the rules for secrets and what to do if one leaks.

### 3. Seed sample products

```bash
node seedProduct.js
```

> **Warning: this is destructive.** It **deletes every product** in the database, then inserts four samples (Wireless Mouse, Mechanical Keyboard, Headphones, USB Hub). Each run gives the products new IDs, so items already in users' carts no longer match a product and are removed the next time those carts load. Users are not affected.

The sample images are loaded from `placehold.co`, so they need an internet connection.

### 4. Run the app

```bash
npm run dev     # development, restarts on file changes (nodemon)
npm start       # plain node
```

Open http://localhost:3000/products, register at `/register`, log in at `/login`, then add products to your cart. To see the real-time updates, open `/cart` in a second tab or browser window while you add products from the first.

### 5. Make yourself an admin (optional)

Register in the shop and confirm your address with the link in the email (in development, the newest file in `mail/`). Then:

```bash
node makeAdmin.js you@example.com            # admin
node makeAdmin.js you@example.com --remove   # customer again
```

Log in again to see "Manage products" in the menu.

## Pages

| Path | Page |
|------|------|
| `/products` | Product list with Add to Cart buttons |
| `/cart` | Cart table with live total |
| `/login`, `/register` | Authentication forms |
| `/verify-email` | The link in the email after registering: a button that confirms the address |
| `/forgot-password` | Asks for a link to choose a new password |
| `/reset-password` | The link in that email: a form for the new password |
| `/admin/products` | Admins add, edit and delete products |
| `/` | Redirects to `/products` |

Login sets two `httpOnly` cookies, which page scripts can't read. `access_token` is a JWT that lasts 15 minutes, and the browser sends it with every request. `refresh_token` goes only to `/api/auth`: when the access token has expired, the page swaps it for a new pair and repeats the request. Each refresh token works once, and the login ends 7 days after the password was typed. `localStorage` holds only the user's name and details, to choose what the nav shows. When logged in, the nav shows "Hi, <name>" and Logout; otherwise it shows Login and Register. If the login can't be renewed, the page forgets the user and redirects to `/login` with a "session has expired" message. Logout ends the session on the server, so copies of its tokens stop working at once, and deletes both cookies. "Logout all devices" does that for every login of the user.

After 10 wrong passwords in a row for one email, logins with it are refused for 15 minutes, from any address. Logins that are already open keep working. Emails without an account get the same answers, after the same time.

After registering, the user gets an email with a link that confirms the address. It works once, for 24 hours. Until then a notice asks for it, but logging in and the cart work as usual. In development, look for the email in the folder `mail/`.

"Forgot your password?" on the login page sends a link that works once, for 30 minutes, at most every 5 minutes. A new password ends all of the user's logins, lifts a lockout and confirms the address. The page gives the same answer for emails without an account.

Registrations, confirmed addresses, logins, failed logins, lockouts, password resets, logouts, detected token theft, changed admin roles and changed products are recorded in the `auditevents` collection, with the user, IP address, time and request ID, and deleted after 90 days. Passwords, tokens and typed email addresses are never saved there.

## API

All responses are JSON in the form `{ success, message?, data? }`. Login and register return `user` instead of `data`. Authenticated routes need the `access_token` cookie that login sets, or this header, which wins if both are sent:

```
Authorization: Bearer <token>
```

| Method | Path | Auth | Body | Description |
|--------|------|------|------|-------------|
| GET | `/health/live` | none | | Liveness: 200 `{ "success": true, "message": "Alive" }` whenever the process answers. Doesn't check the database. |
| GET | `/health/ready` | none | | Readiness: 200 with `data: { database: "connected" }`, or 503 when the database isn't connected or the server is shutting down |
| GET | `/api/health` | none | | The original check, kept for existing callers: `{ "success": true, "message": "Shopping Cart API is running" }` |
| POST | `/api/auth/register` | none | `{ name, email, password }` | Create a `customer` account. The name can have 100 characters and the email 254. The password must be at least 8 characters and at most 72 bytes (bcrypt's limit). Returns 201 and sends an email with a link to confirm the address, or 409 if the email is taken. |
| POST | `/api/auth/verify-email` | none | `{ token }` | Confirms the address. Returns 400 if the link is invalid, expired or already used. |
| POST | `/api/auth/verify-email/resend` | user | | Sends a new link. Returns 429 if one was sent in the last 5 minutes, or 503 if it can't be sent. |
| POST | `/api/auth/forgot-password` | none | `{ email }` | Sends a link to choose a new password, if the email has an account. Always returns 200 with the same message. |
| POST | `/api/auth/reset-password` | none | `{ token, password }` | Sets a new password and ends all of the user's sessions. Returns 400 if the link is invalid, expired or already used, or the password breaks the rules. |
| POST | `/api/auth/login` | none | `{ email, password }` | Returns `{ user }` and sets the `access_token` and `refresh_token` cookies, 401 for wrong credentials, or 429 after 10 wrong passwords for that email. |
| POST | `/api/auth/refresh` | `refresh_token` cookie | | Sets a new pair of cookies. Returns 401 and deletes both when the session has ended or the token was already used. |
| POST | `/api/auth/logout` | none | | Ends the session named by either cookie or by the `Authorization` header, and deletes both cookies. |
| POST | `/api/auth/logout-all` | user | | Ends all of the user's sessions, on every device. |
| GET | `/api/users/profile` | user | | The logged-in user |
| GET | `/api/users/admin` | admin | | Tells the admin page whether the user is an admin (403 for customers) |
| GET | `/api/products` | none | | All products, newest first |
| GET | `/api/products/:id` | none | | One product. Returns 400 for an invalid ID and 404 if it doesn't exist. |
| POST | `/api/products` | admin | `{ name, image, price, stock, description? }` | Adds a product and returns 201. `image` is a full `https://` address, `price` is above 0 with at most 2 decimals, and `stock` is a whole number. |
| PATCH | `/api/products/:id` | admin | any of the same fields | Changes only the fields that are sent. |
| DELETE | `/api/products/:id` | admin | | Deletes the product. Carts drop it the next time they load. |
| GET | `/api/cart` | user | | The user's cart summary |
| POST | `/api/cart/add` | user | `{ productId, quantity? }` | Add a product. `quantity` defaults to 1 and must be a positive integer. |
| PATCH | `/api/cart/items/:productId` | user | `{ action: "increase" \| "decrease" }` | Change the quantity by 1. Decreasing to 0 removes the item. |
| DELETE | `/api/cart/items/:productId` | user | | Remove the item |

Every cart endpoint returns the same **cart summary** in `data`:

```json
{
  "items": [
    {
      "product": { "_id": "…", "name": "Mechanical Keyboard", "image": "…", "price": 2499, "stock": 15, "description": "…" },
      "quantity": 2,
      "subtotal": 4998
    }
  ],
  "totalItems": 2,
  "totalPrice": 4998
}
```

Prices are in Indian rupees (INR).

Error status codes:

- **400:** invalid input, an invalid ID, malformed JSON, or not enough stock
- **401:** missing, invalid or expired token, or its session has ended
- **403:** wrong role, plain http in production, or a `POST`, `PATCH` or `DELETE` sent by another website's page (CSRF protection: the `Origin` header must be this server or listed in `CORS_ORIGINS`)
- **404:** product or cart item not found
- **413:** request body over 100 KB
- **500:** unexpected server error

Invalid input lists every bad field. `message` is always the first one:

```json
{
  "success": false,
  "message": "Name is required",
  "errors": [
    { "field": "name", "message": "Name is required" },
    { "field": "email", "message": "Please enter a valid email" }
  ]
}
```

Other errors, such as not enough stock, have only `success` and `message`.

### Health checks and shutdown

A load balancer or Kubernetes uses the two checks differently: when `/health/live` fails, restart the process; when `/health/ready` fails, stop sending it traffic. None of the health checks are rate limited or cached, and successful ones aren't logged.

On `SIGTERM` (a deploy, `docker stop`) or `SIGINT` (Ctrl+C), the server shuts down gracefully: `/health/ready` starts answering 503, Socket.IO clients are disconnected (they reconnect on their own), new connections are refused, requests already in progress finish and emails still being sent go out, then the database connection closes and the process exits 0. If that takes longer than `SHUTDOWN_TIMEOUT_MS` (default 8000), the remaining connections are cut and it exits 1. Press Ctrl+C twice to exit at once.

### Example with curl

```bash
# -c saves the login cookie in a file, -b sends it
curl -s -c cookies.txt -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"password123"}'

curl -s -X POST http://localhost:3000/api/cart/add \
  -b cookies.txt -H "Content-Type: application/json" \
  -d '{"productId":"<id from /api/products>"}'
```

## Real-time updates (Socket.IO)

1. **Connect.** Every page loads `public/js/cart-live.js` from the footer. If a user is logged in, it connects with `io()`, and the browser sends the login cookie along. Other clients pass `auth: { token }`.
2. **Authenticate.** The server verifies the JWT in the handshake and rejects the connection if the token is missing or invalid, or its session has ended. It then puts the socket in two private rooms, `user:<userId>` and `session:<sessionId>`.
3. **Initial state.** On connect, the server immediately emits `cart:updated` with the user's current cart summary, so the badge is correct on page load.
4. **Changes.** After a successful add, increase, decrease or remove, the cart controller emits `cart:updated` with the new summary to `user:<userId>`. Every tab and device of that user receives it. Other users don't.
5. **Rendering.** `cart-live.js` updates the nav badge (`#cart-count`) and re-dispatches the summary as a browser `cart:updated` event. On `/cart`, `cart.js` listens for that event and redraws the table and total.
6. **End.** The server closes the connection when its access token expires, or when the login ends, here or on another device. The page then renews the login and reconnects, or goes to `/login` if the login is over.

| Event | Direction | Payload |
|-------|-----------|---------|
| `cart:updated` | server → client | Cart summary (same shape as the API's `data`) |

The tab that made the change also renders straight from the HTTP response, so it updates even if its socket is disconnected.

## HTTPS in production

The app speaks http only. In production it needs a proxy in front (Nginx or the hosting platform) that handles https and sets the `X-Forwarded-Proto` header. A page opened with `http://` redirects to `APP_URL`. The API and every change answer 403 over http, because their passwords and tokens have already travelled unencrypted. Only the health checks work without https.

[docs/security.md](docs/security.md) checks the app against the OWASP Top 10 and lists what is still open.

## Testing

### API tests (Jest + Supertest)

```bash
npm test
```

These 583 tests run against an in-memory MongoDB (mongodb-memory-server), so they don't need `.env`, a running server or your real database. The first run downloads a MongoDB binary (about 880 MB for version 8.3 on Windows), and later runs take a few seconds.

| File | Covers |
|------|--------|
| `tests/auth.test.js` | Register and login: success, password hashing, email normalisation, missing or invalid fields, short passwords, duplicate emails, wrong credentials, the token's subject, algorithm and expiry |
| `tests/authCookie.test.js` | The login cookie: its attributes and expiry, no token in the response body, requests authenticated by cookie, the header winning over the cookie, logout deleting it |
| `tests/refreshToken.test.js` | Login renewal: new tokens each time, a used token ends the session, parallel requests from several tabs, expired sessions and deleted users, only hashes in the database, logout |
| `tests/logout.test.js` | Logout cancels copied access tokens at once, on one device or all; other devices and users are left alone; tokens without a live session are refused |
| `tests/audit.test.js` | The audit log: which actions are recorded and which aren't, no passwords or tokens in it, a problem with it doesn't stop a login, events expire after 90 days |
| `tests/lockout.test.js` | 10 wrong passwords lock an email for 15 minutes: when it starts and ends, 50 parallel guesses, the same answers and work for unknown emails, the email isn't stored in readable form |
| `tests/emailVerification.test.js` | Confirming an address: the email and its link, once only, 24 hours, a new link at most every 5 minutes, what happens when no email can be sent |
| `tests/passwordReset.test.js` | A forgotten password: the same answer for every email, a link that works once for 30 minutes, all logins and live connections ended, a login under way refused, a lockout lifted |
| `tests/background.test.js` | Work that goes on after the response: waiting for it, and logging its errors |
| `tests/mailer.test.js` | Sending through a small real SMTP server, or saving as a file; an address can't add a recipient or choose a path; nothing is sent unencrypted when encryption is required |
| `tests/https.test.js` | Production over http: pages redirect to https at our own address, the API and all changes are refused, health checks work |
| `tests/csrf.test.js` | CSRF: changing requests from another site, subdomain or port are refused with 403; our own pages, allowlisted sites and non-browser clients work |
| `tests/authMiddleware.test.js` | 401 for missing, malformed, expired, wrongly signed, `alg: none` and HS512 tokens, and for deleted users; 403 for a customer on the admin route; 401 on every cart route without a token |
| `tests/products.test.js` | Product list (empty, newest first, public) and product detail (found, 404, invalid ID) |
| `tests/adminProducts.test.js` | Admins add, edit and delete products: every rule for the input, customers refused, two edits at the same moment, carts that hold the product, the audit log |
| `tests/access.test.js` | A list of all API routes and who may call each; a user can't reach another user's profile or cart |
| `tests/makeAdmin.test.js` | The script that gives and takes the admin role; unconfirmed addresses are refused |
| `tests/pages.test.js` | `/` redirect, `/api/health`, product list page contents and HTML escaping, the other pages render, nav markup, removed test pages return 404 |
| `tests/health.test.js` | `/health/live` and `/health/ready`: 503 before the database connects and while shutting down, `Cache-Control: no-store`, `Connection: close` during shutdown, not rate limited |
| `tests/shutdown.test.js` | Graceful shutdown with a real server: in-flight requests finish, new connections are refused, keep-alive doesn't delay the exit, Socket.IO clients are disconnected, background work finishes before the database closes, the timeout and a second signal exit 1 |
| `tests/nosqlInjection.test.js` | NoSQL operator injection: `$ne`, `$gt` and `$regex` objects in every body field and form body, and `$ne` as a route ID, all refused with 400; what `mongoose.sanitizeFilter` does to an operator |
| `tests/validation.test.js` | Schema validation: the 400 shape with every bad field listed, unknown fields dropped, 401 before 400, the `validate` middleware, the 72-byte password limit, and the longest name and email |
| `tests/errorHandler.test.js` | Malformed JSON (400), a body that is too large (413), a badly encoded URL (400), an unsupported charset (415); request bodies never logged; real errors still 500 |
| `tests/caching.test.js` | Compression (brotli, gzip, none for tiny responses), versioned asset URLs cached for a year, `no-cache` for pages and wrong versions, `no-store` for the API, 304 for unchanged files |
| `tests/socket.test.js` | Live updates with a real server and real Socket.IO clients: every tab of a user gets every change (WebSocket and polling), other users never do, a new tab gets the current cart, bad tokens are refused, and a connection closes when its login ends or its token expires |
| `tests/cart.test.js` | Every cart route: totals and subtotals, merging lines, stock limits, invalid quantities and IDs, missing carts and items, deleted products, separate carts per user, and the `cart:updated` emit after each change (with a fake `io`) |

### End-to-end browser test

```bash
npm run dev            # in one terminal
npm run test:e2e       # in another
```

`e2e/cart-flow.js` drives the installed Google Chrome. It:

1. registers a new `e2e-<timestamp>@example.com` user and logs in
2. opens a second tab on `/cart`
3. adds the first in-stock product
4. checks that the second tab and the nav badge update live
5. increases, decreases and removes the item, checking both tabs
6. checks the nav shows the signed-in user
7. swaps in a forged cookie, without a refresh token, and checks the browser is sent to login with the session cleared, then logs in again and checks that logout deletes the cookie
8. checks that `/` redirects to `/products`

Options:

- `HEADLESS=1` hides the browser.
- `SLOW_MO=<ms>` changes the delay between steps (the default is 1000 when the browser is visible).
- `BASE_URL` points the test at another server.

`e2e/csrf.js` (`npm run test:e2e:csrf`) logs in, opens a page of "another site" (a small server on another port) and checks that its forms can't change the cart or log the user out.

`e2e/session.js` (`npm run test:e2e:session`) deletes the access token and checks that pages renew the login by themselves: on a click, on page load, in three tabs at once, and after a server error. It also checks that a copied token stops working at logout, that other open tabs go to login by themselves, and that "Logout all devices" logs out a second browser.

`e2e/verify-email.js` (`npm run test:e2e:verify`) registers, opens the link from the saved email and confirms the address. The server must run in this folder without `SMTP_URL`.

`e2e/password-reset.js` (`npm run test:e2e:reset`) resets a password with the link from the saved email and checks that a second browser is logged out by itself. It has the same requirements.

`e2e/admin-products.js` (`npm run test:e2e:admin`) makes its own user an admin with `makeAdmin.js`, then adds, edits and deletes a product while a second user has it in the cart. It takes the role away again at the end. It has the same requirements.

On failure `cart-flow.js` saves `e2e/failure.png`. The test needs seeded products, and each run leaves its test user in the database.

## Project structure

```
shopping-cart/
├── server.js               Entry point: loads .env, attaches Socket.IO, connects to MongoDB, listens
├── app.js                  Express app (middleware, views, routes, error handlers); importable by tests
├── socket.js               Socket.IO setup: JWT handshake, per-user rooms
├── seedProduct.js          Replaces all products with 4 samples (destructive)
├── makeAdmin.js            Makes a user an admin, or a customer again
├── config/db.js            Mongoose connection
├── models/                 User, Product, Cart (one per user), Session (one per login), AuditEvent, LoginAttempts, EmailToken
├── controllers/            auth, email, password reset, product and cart logic
├── routes/                 API routes and EJS page routes
├── middleware/             Auth, validation, rate limits, security headers, https, CSRF check, caching, logging, error handler
├── schemas/                zod schemas for request bodies and URL parameters
├── utils/cartSummary.js    Builds the cart summary used by the API and sockets
├── utils/sessions.js       Creates, renews and ends login sessions
├── utils/audit.js          Records sensitive actions in the audit log
├── utils/loginAttempts.js  Counts login attempts per email and locks after 10
├── utils/mailer.js         Sends emails, or saves them in mail/
├── utils/emailTokens.js    One-time tokens for links in emails
├── utils/passwords.js      Hashes and checks passwords
├── utils/background.js     Work that goes on after the response
├── utils/closeSockets.js   Closes the live connections of an ended login
├── utils/accessToken.js    Signs, checks and reads access tokens
├── utils/authCookie.js     Sets, deletes and reads the login cookies
├── utils/assets.js         Versioned URLs for scripts and styles (`?v=<content hash>`)
├── views/                  EJS pages and header/footer partials
├── public/css, public/js   Styles and one browser script per page; cart-live.js holds the socket
├── tests/                  Jest + Supertest API tests and their helpers
├── e2e/cart-flow.js        Browser end-to-end test
└── demo/                   Standalone bcrypt and JWT examples, not used by the app
```

## Known limitations

- **Stock is not reserved.** It is checked when adding or increasing, but never decremented. Two users can each add the last unit, and nothing is decremented at checkout because there is no checkout step.
- **Pages aren't protected on the server.** The page routes don't check the login cookie. Only the API is protected. A logged-out visitor sees a "please login" message rather than a redirect.
- **Admins are made on the command line.** New users always get the `customer` role, and only `makeAdmin.js` changes it.
- **Product images are addresses on other sites.** There is no upload.
- **Reseeding clears carts.** Running `node seedProduct.js` changes product IDs, which empties existing carts.
- **Images need the internet.** The sample product images come from `placehold.co`.

## Submitting

Upload the project **without** `node_modules/` and **without** `.env`. Both are listed in `.gitignore`. Reviewers recreate them with `npm install` and their own `.env` from `.env.example`.
