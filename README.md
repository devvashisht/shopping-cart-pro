# A forgotten password no longer means a lost account

**Week 4, step 4** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

"Forgot your password?" on the login page sends a link by email. It works once, for 30 minutes. Choosing a new password logs out every device of the user.

## The problem

- Whoever forgot the password lost the account.
- A user whose password was stolen couldn't change it, so the thief stayed logged in.
- After ten wrong passwords, even the owner had to wait 15 minutes.

## How it works

1. The user types their email. The answer is always the same and comes at once, so neither its text nor its time tells who has an account.
2. Only then does the server look for the user. If there is one, it saves the hash of a random token and emails a link with the token after the `#`.
3. The link opens a form. It sends the token and the new password. A password that breaks the rules doesn't use up the link.
4. The server deletes the token, saves the new password, ends all of the user's logins, closes their live connections and lifts a lockout.
5. A login with the old password can be under way at that moment. So login looks at the password again after creating its session, and is refused if it has changed.
6. The email is sent after the answer. When the server is told to stop, it waits for that.

## What changed in the code

| File | Change |
|---|---|
| [controllers/passwordController.js](controllers/passwordController.js) | new: sends the link, and saves the new password |
| [utils/background.js](utils/background.js) | new: work after the answer, and a way to wait for it |
| [utils/shutdown.js](utils/shutdown.js) | waits for that work before closing the database |
| [controllers/authController.js](controllers/authController.js) | login looks at the password again after creating its session |
| [controllers/emailController.js](controllers/emailController.js) | confirming an address can now be used by both links |
| [utils/passwords.js](utils/passwords.js) | moved out of `authController.js`: hashing and checking passwords |
| [utils/closeSockets.js](utils/closeSockets.js) | moved out of `authController.js`: closes live connections |
| [middleware/rateLimit.js](middleware/rateLimit.js) | the new routes don't share the limit for wrong passwords |
| [views/forgot-password.ejs](views/forgot-password.ejs) | new: asks for the email |
| [views/reset-password.ejs](views/reset-password.ejs) | new: asks for the new password |
| [public/js/password-reset.js](public/js/password-reset.js) | new: the script of both pages |
| [public/js/session.js](public/js/session.js) | a page opened from an email no longer goes to login, which lost the link |
| [tests/passwordReset.test.js](tests/passwordReset.test.js) | new: 26 tests |
| [tests/background.test.js](tests/background.test.js) | new: 2 tests |
| [e2e/password-reset.js](e2e/password-reset.js) | new: the same in Chrome, with two browsers |

Also the routes, input schemas, three models, the link on the login page, `server.js`, a helper shared by two browser tests, and 11 new cases in existing tests.

The key part, shortened:

```js
if (!(await User.exists({ _id: user._id, password: user.password }))) {
    await endSessionById(session.sessionId);
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-04-step-03...week-04-step-04)

## Benefits

- Users get back in without help.
- After a stolen password, one form changes it and logs the thief out everywhere.
- Asking for a link reveals nothing about who has an account.
- Emails that are being sent survive a deploy.

## Proof

- 37 new tests failed before the code existed.
- Nine safeguards were removed one at a time in a copy. A test noticed each.
- With a mail server that needs 1.5 s, the answer took 12.6 ms for a known email and 12.1 ms for an unknown one (medians of 30 on one laptop).
- The real server, told to stop while sending an email, sent it and then exited normally.
- 469 tests in all.

## Limits

- Whoever can read a user's email can take the account. That is true of every reset by email.
- A crash while sending loses the email. A job queue in phase 5 fixes that.
- If the email can't be sent, the user isn't told, because that would show that the account exists.
- There is no page to change the password while logged in.

## Try it

```
npm install
npx jest tests/passwordReset.test.js tests/background.test.js
```

To watch it in Chrome, start the app with `npm run dev` (it needs a `.env`, see `.env.example`), then run `npm run test:e2e:reset` in a second terminal.

There is also a [longer explanation with a diagram](docs/steps/week-04/step-04-password-reset.html). Download the file and open it in a browser.

---

Previous: [A link by email confirms that the address is yours](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-03-email-verification) · Next: [Admins run the shop from a page, not the database](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-05-admin-products)
