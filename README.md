# A record of every login and logout

**Week 4, step 1** of making this shopping cart production-ready.

> This README covers only what this branch changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Sensitive actions are now saved in an audit log in the database: who did what, when, and from which address. After a break-in, it shows what happened on an account.

## The problem

- The server log showed that a login failed, but not whose account was tried.
- It is printed as text and gone when the terminal closes, so nobody could look back later.

## How it works

1. Six actions are recorded: registration, login, failed login, logout, logout on all devices, and a used login token that comes back, which means someone has a copy.
2. `recordEvent` saves the user, the IP address, the time and the request's ID. The same ID is in the server log, so one leads to the other.
3. If saving fails, the user can still log in. The problem goes to the server log.
4. A failed login with an unknown email is saved without that email, because people sometimes type their password there.
5. MongoDB deletes events after 90 days, because IP addresses are personal data.

## What changed in the code

| File | Change |
|---|---|
| [models/AuditEvent.js](models/AuditEvent.js) | new: what an event holds, and its 90 days |
| [utils/audit.js](utils/audit.js) | new: `recordEvent`, the only code that writes events |
| [controllers/authController.js](controllers/authController.js) | records each action |
| [utils/sessions.js](utils/sessions.js) | says whose login it ended, not only which one |
| [tests/audit.test.js](tests/audit.test.js) | new: 13 tests |

The key part, shortened:

```js
async function recordEvent(req, action, userId) {
    try {
        await AuditEvent.create({ action, user: userId, ip: req.ip, requestId: req.id });
    } catch (err) {
        req.log.error({ err, action, userId }, "Unable to save an audit event");
    }
}
```

[See every changed line](https://github.com/devvashisht/shopping-cart-pro/compare/week-03...week-04-step-01)

## Benefits

- "Was it me?" can be answered: when an account was used, and from where.
- Many failed logins on one account show an attack.
- Later steps, such as admin actions, can be recorded the same way.

## Proof

- The tests were written first; 11 of 13 failed on the old code. The other 2 check what must not be recorded.
- A test searches the saved events for passwords and tokens and finds none.
- 374 tests in all.

## Limits

- There is no page to read the events yet. Look at the collection `auditevents` with a database tool.
- Anyone who can write to the database can change the record.

## Try it

```
npm install
npx jest tests/audit.test.js
```

There is also a [longer explanation with a diagram](docs/steps/week-04/step-01-audit-log.html). Download the file and open it in a browser.

---

Previous: [Live connections end with the login](https://github.com/devvashisht/shopping-cart-pro/tree/week-03/step-06-socket-expiry) · Next: [Ten wrong passwords lock an account for 15 minutes](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-02-account-lockout)
