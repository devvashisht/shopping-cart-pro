# Security review

The app checked against the [OWASP Top 10:2025](https://top10.owasp.org/2025), the best-known list of web application risks. Reviewed on 29 December 2026, at the end of week 4. Go through it again when a feature adds a new kind of input, a new role or a new outside service.

"Open" lists what isn't solved, and where it will be.

## Fixed during this review

| Problem | Risk | Fix |
|---------|------|-----|
| Registration checked the email with a pattern that gets very slow for long input. One 90 KB request, without a login, stopped the whole server for 13 seconds. | A10, A06 | An email has at most 254 characters, checked before the pattern (`schemas/authSchemas.js`). A name has at most 100. |
| With an `smtp://` address, the mail login and the password reset links were sent readable if the mail server didn't offer encryption, or someone on the way removed the offer. | A04 | In production, no encryption means no email (`utils/mailer.js`). |
| Production accepted an `http://` address for the links in emails. | A02, A04 | The server doesn't start (`config/env.js`). |
| Production answered on plain http. | A04 | Pages redirect to https; the API and all changes are refused (`middleware/https.js`). |

## The ten risks

### A01: Broken access control

*Someone reads or changes what isn't theirs.*

- The user always comes from the session, never from the request. No route takes a user ID or cart ID.
- Admin routes check the role in the database on every request. Only `makeAdmin.js`, on the server, changes a role.
- `tests/access.test.js` lists every API route with who may call it, and fails for a route that isn't listed.
- Other websites can't act in a user's name: `SameSite=Strict` cookies and a check of the `Origin` header, also for live connections.
- The server never opens an address that a user typed, so it can't be sent to internal systems (SSRF).

**Open:** nothing known.

### A02: Security misconfiguration

*Unsafe settings, or defaults that nobody changed.*

- All settings are checked at startup. In production, a short secret, a missing mail server, an `http://` address or a missing proxy stops the start.
- Strict security headers: no inline scripts, no framing, HSTS in production.
- Errors tell the user nothing about the inside; the details go to the log.

**Open:** database access rules and server setup come with deployment (phase 7).

### A03: Software supply chain failures

*A package we use is vulnerable, or was hijacked.*

- `package-lock.json` fixes the exact version and checksum of all 604 packages. `npm ci` installs exactly those.
- `npm audit --omit=dev` finds nothing. `npm audit signatures` confirmed that the installed packages are the ones the registry signed.
- Dependabot opens pull requests for updates every week, for versions that are at least 7 days old (`.github/dependabot.yml`).

**Open:** 19 moderate findings in the development tools Jest and nodemon, which never run in production; npm's only fix is a downgrade. Four packages may run a script when they are installed (`bcrypt` is the only one the app itself needs). Automatic checks for each pull request come in phase 7.

### A04: Cryptographic failures

*Secrets are readable, on the way or in storage.*

- Passwords are stored as bcrypt hashes with cost 12. Of refresh tokens and email links, the database holds only hashes.
- Tokens come from the system's secure random generator. Access tokens are signed with HS256, and no other algorithm is accepted.
- In production: https only, `Secure` cookies, encrypted email.

**Open:** the app doesn't check that the database connection is encrypted. `mongodb+srv://` addresses (Atlas) are by default; a plain `mongodb://` address needs `tls=true`. Live connections skip the https check, because Socket.IO answers them before Express: browsers don't send the login cookie without https, but another program could send its token. The proxy must redirect or refuse plain http there too (phase 5).

### A05: Injection

*Input is run as a command or as code.*

- Every route with input has a schema that allows only known fields of the right type, so MongoDB operators can't get in. `tests/nosqlInjection.test.js` covers every route.
- Pages escape what they show, scripts build pages with `textContent`, and the security policy blocks inline scripts as a second barrier.
- Emails contain nothing a user typed.

**Open:** nothing known.

### A06: Insecure design

*The feature works as planned, but the plan can be abused.*

- 10 wrong passwords lock an email for 15 minutes, counted before the password is checked, so parallel guesses don't help.
- Login and password reset don't tell who has an account.
- One user gets a verification or reset email at most every 5 minutes.

**Open:**
- **Successful registrations are limited only by the general 300 requests per address in 15 minutes.** Each sends an email, so someone could use the shop to write to hundreds of strangers. It needs its own limit before the shop goes live.
- Anyone who knows an email can keep its login locked. Open logins and the reset link still work.
- Registration tells whether an email is taken (a choice made in week 4).
- Stock isn't reserved yet (#4, phase 3).

### A07: Authentication failures

*Someone gets in as another user.*

- An access token lasts 15 minutes, and a refresh token works once. A used one that comes back ends the login.
- Logout, "Logout all devices" and a password reset end sessions at once, live connections included.
- Links in emails work once and expire.

**Open:** passwords aren't compared with lists of leaked ones, and there is no second factor, also not for admins. Neither is on the roadmap yet.

### A08: Software or data integrity failures

*Code or data is trusted without checking where it comes from.*

- Pages load scripts only from this server.
- The role and the prices always come from the database, never from the browser.

**Open:** signed messages from the payment provider come with payments (phase 3), and a protected build and deploy in phase 7.

### A09: Security logging and alerting failures

*An attack happens and nobody notices.*

- The audit log records logins, failed logins, lockouts, resets, token theft, role changes and product changes for 90 days.
- Each request has an ID that connects the audit log with the server log. Passwords and tokens are kept out of both.

**Open:** nobody is alerted; someone has to look (phase 8). Whoever can write to the database can change the audit log.

### A10: Mishandling of exceptional conditions

*Something unexpected happens, and the app fails in an unsafe way.*

- If a check itself fails, for example because the database is down, the answer is an error, never access.
- Requests are limited to 100 KB, a mail server gets 5 seconds, and a shutdown has a time limit.
- Changes to the cart and one-time links are single atomic updates, so nothing stays half done.

**Open:** work that goes on after the response is lost in a crash (phase 5).

## Secrets

The app has three: `JWT_SECRET`, and the logins inside `MONGO_URI` and `SMTP_URL`.

**Rules**
- They live only in `.env` on your computer, which Git ignores, and in the hosting platform's settings for production. Never in code, tests, a log, a screenshot or a chat.
- `.env.example` holds names and made-up values only.
- Development and production never share a secret or a database.
- The app's database user can read and write this one database, and nothing else.

A search of the whole Git history on 29 December 2026 found no `.env` file and no real login in an address, only made-up examples. It looked for a few well-known patterns, so it is no proof.

**If one leaks, replace it.** Deleting it from the code isn't enough: it stays in the Git history and in every copy.

| Secret | How to replace it | What users notice |
|--------|-------------------|-------------------|
| `JWT_SECRET` | Put in a new random value (the command is in `README.md`) and restart. | Next to nothing: pages renew their login by themselves. Lockouts start again from zero. |
| `MONGO_URI` | Create a new database user, put it in, restart, delete the old user. | Nothing, but whoever had it could read all data. Then also end all logins by emptying the `sessions` collection. |
| `SMTP_URL` | Create a new login at the email provider, put it in, restart, delete the old one. | Nothing. |

## Switch on in GitHub

These are settings of the repository, under Settings → Advanced Security. A file can't do it:

- [ ] **Dependabot alerts** and **Dependabot security updates**: report known vulnerabilities at once and propose the fix
- [ ] **Secret Protection** with **push protection**: refuses a push that contains a known kind of secret
