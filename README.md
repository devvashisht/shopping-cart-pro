# A link by email confirms that the address is yours

**Week 4, step 3** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

After registering, a user gets an email with a link. Pressing a button on its page confirms the address. The link works once, for 24 hours. The app can now send email, which password reset will need too.

## The problem

- Anyone could register with any address: one with a typo, or someone else's.
- The app couldn't send email at all.

## How it works

1. Registration creates a random token, saves only its hash, and emails a link with it.
2. The token is after the `#` in the link. Browsers don't send that part to the server, so it is in no log.
3. The link opens a page with a button. Opening it changes nothing, because some mail programs open every link to check it.
4. The button sends the token. The server finds and deletes it in one step, so it works once, and notes when the address was confirmed.
5. Until then, the user can log in and use the cart. A notice asks to confirm and offers a new link, at most every 5 minutes.
6. If the email can't be sent, the user is registered all the same.
7. In development, emails are saved as text files in `mail/`. In production they go through the mail server in `SMTP_URL`.

## What changed in the code

| File | Change |
|---|---|
| [utils/mailer.js](utils/mailer.js) | new: sends an email, or saves it as a file |
| [models/EmailToken.js](models/EmailToken.js) | new: the hash of a token, its user, purpose and end |
| [utils/emailTokens.js](utils/emailTokens.js) | new: creates tokens and uses them once |
| [controllers/emailController.js](controllers/emailController.js) | new: writes the email, confirms the address, sends a new link |
| [controllers/authController.js](controllers/authController.js) | registration sends the email; login says if the address is confirmed |
| [models/User.js](models/User.js) | `emailVerifiedAt` and `verificationSentAt` |
| [config/env.js](config/env.js) | `APP_URL`, `SMTP_URL`, `MAIL_FROM`, `MAIL_DIR` |
| [views/verify-email.ejs](views/verify-email.ejs) | new: the page with the button |
| [public/js/verify-email.js](public/js/verify-email.js) | new: sends the token when the button is pressed |
| [public/js/verify-notice.js](public/js/verify-notice.js) | new: the button for a new link |
| [public/js/session.js](public/js/session.js) | shows the notice until the address is confirmed |
| [tests/emailVerification.test.js](tests/emailVerification.test.js) | new: the whole feature through the API |
| [tests/mailer.test.js](tests/mailer.test.js) | new: sending through a small real mail server, and saving as a file |
| [e2e/verify-email.js](e2e/verify-email.js) | new: the same in Chrome |

Also the routes, the input schema, the rate limit's list of routes with a token, one audit event, styles and test setup.

The key part, shortened:

```js
const taken = await EmailToken.findOneAndDelete({
    _id: hash(token),
    purpose,
    expiresAt: { $gt: new Date() }
}).lean();
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-04-step-02...week-04-step-03)

## Benefits

- A confirmed address really reaches the user, so later emails can rely on it.
- An attacker can't change the email: the link's host comes from our settings, and the text contains nothing that a user typed.
- A user gets at most one of these emails every 5 minutes, so the shop can't be used to flood an inbox quickly.
- Developing needs no mail account.

## Proof

- The tests were written first: 34 new or changed ones failed, and the 5 for the mailer couldn't start without the code.
- The same link used twice at the same moment works once. Ten requests for a new link send one email.
- The browser test finds no token in any address sent to the server.
- 430 tests in all.

## Limits

- Registration waits for the mail server. Sending in the background comes in phase 5.
- After confirming on another device, the notice stays until the next login or until its button is pressed.
- No real email provider has been tried yet.

## Try it

```
npm install
npx jest tests/emailVerification.test.js tests/mailer.test.js
```

To watch it in Chrome, start the app with `npm run dev` (it needs a `.env`, see `.env.example`), then run `npm run test:e2e:verify` in a second terminal.

There is also a [longer explanation with a diagram](docs/steps/week-04/step-03-email-verification.html). Download the file and open it in a browser.

---

Previous: [Ten wrong passwords lock an account for 15 minutes](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-02-account-lockout) · Next: [A forgotten password no longer means a lost account](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-04-password-reset)
