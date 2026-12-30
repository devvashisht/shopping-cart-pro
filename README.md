# Week 4: Accounts and admin

> This README covers only what week 4 changed. For the whole project, see the [README on `main`](https://github.com/devvashisht/shopping-cart-pro/blob/main/README.md).

Week 4 protects accounts and gives the shop an admin: guessing one account's password is limited however many addresses the guesses come from, users can confirm their email address and replace a forgotten password, admins manage products on a page, and sensitive actions leave a record.

Each step has its own branch, with a README that explains only that change.

| Step | What it does | Fixes |
|---|---|---|
| 1 | [A record of every login and logout](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-01-audit-log) |  |
| 2 | [Ten wrong passwords lock an account for 15 minutes](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-02-account-lockout) | #13 |
| 3 | [A link by email confirms that the address is yours](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-03-email-verification) |  |
| 4 | [A forgotten password no longer means a lost account](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-04-password-reset) |  |
| 5 | [Admins run the shop from a page, not the database](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-05-admin-products) |  |
| 6 | [One registration can no longer stop the shop](https://github.com/devvashisht/shopping-cart-pro/tree/week-04/step-06-security-review) |  |

## Benefits

- **A record of every login and logout:** "Was it me?" can be answered: when an account was used, and from where.
- **Ten wrong passwords lock an account for 15 minutes:** More addresses no longer mean more guesses on one account.
- **A link by email confirms that the address is yours:** A confirmed address really reaches the user, so later emails can rely on it.
- **A forgotten password no longer means a lost account:** Users get back in without help, and a new password logs a thief out everywhere.
- **Admins run the shop from a page, not the database:** Prices and stock change in seconds, without the database password.
- **One registration can no longer stop the shop:** A single request can't block everyone, and production never accepts or sends secrets unencrypted.

[See every line changed in week 4](https://github.com/devvashisht/shopping-cart-pro/compare/week-03...week-04) · [Detailed notes for the week](docs/weeks/week-04-accounts-and-admin.md)
