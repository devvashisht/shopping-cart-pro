# Ten wrong passwords lock an account for 15 minutes

**Week 4, step 2** of making this shopping cart production-ready. Fixes #13 in the [roadmap](ROADMAP.md).

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Password guesses are now counted per email, not only per internet address. An attacker with many addresses gets 10 guesses on an account every 15 minutes, no matter how many addresses they use.

## The problem

- Failed logins were limited per address only. With 1,000 addresses, an attacker had 10,000 guesses on one account in 15 minutes.
- Login answered after about 15 ms for an unknown email and 593 ms for a known one. That difference showed who has an account.
- If the script of the login or register page didn't load, the browser put the password in the page address, and from there it got into the server log.

## How it works

1. Each login first adds 1 to the count for its email. From the 11th in a row, the answer is 429 with the time left, even for the right password.
2. Counting comes before the slow password check, in one database update. So 50 guesses sent at once can't slip through together.
3. A successful login sets the count back to zero. The lock ends after 15 minutes, and trying during it doesn't extend it.
4. Emails that nobody has get the same answers, after the same slow check against a hash that belongs to nobody.
5. The count is stored under a keyed hash of the email, because people sometimes type their password in that field.
6. The two forms have `method="post"`, so the browser never puts their fields in the address.

## What changed in the code

| File | Change |
|---|---|
| [models/LoginAttempts.js](models/LoginAttempts.js) | new: one count per email, deleted when it no longer matters |
| [utils/loginAttempts.js](utils/loginAttempts.js) | new: counts an attempt, decides if it may go on, clears the count |
| [controllers/authController.js](controllers/authController.js) | counts first, then always does the slow password check |
| [models/AuditEvent.js](models/AuditEvent.js) | new action `account_locked` |
| [views/login.ejs](views/login.ejs) | `method="post"` |
| [views/register.ejs](views/register.ejs) | `method="post"` |
| [tests/lockout.test.js](tests/lockout.test.js) | new: 13 tests |
| [tests/pages.test.js](tests/pages.test.js) | 2 new tests for the forms |
| [tests/security.test.js](tests/security.test.js) | two CORS tests no longer wait for a missing database |

The key part, shortened:

```js
const attempt = await startAttempt(email);

const user = await User.findOne(mongoose.sanitizeFilter({ email })).select("+password");

const isPasswordValid = await bcrypt.compare(password, user?.password ?? NOBODYS_HASH);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-04-step-01...week-04-step-02)

## Benefits

- More addresses no longer mean more guesses on one account.
- Login no longer reveals who has an account, by its answer or its time.
- The count is in the database, so it holds with several servers and after a restart.
- Logins that are already open keep working during a lock.

## Proof

- The tests were written first; 10 of the 15 failed on the old code. The other 5 check what must stay the same.
- 50 guesses at the same moment: 10 passwords are checked, 40 requests are refused.
- Login now takes about 535 ms for a known email and 521 ms for an unknown one (medians on one laptop).
- 389 tests in all.

## Limits

- Anyone who knows an email can lock its logins for 15 minutes, again and again. That is why the lock is short.
- One common password tried on many accounts stays below 10 on each. Only the limit per address slows that down.
- Registration still says when an email is already taken.

## Try it

```
npm install
npx jest tests/lockout.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-04/step-02-account-lockout.html). Download the file and open it in a browser.

---

Previous: [A record of every login and logout](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-01-audit-log) · Next: [A link by email confirms that the address is yours](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-03-email-verification)
