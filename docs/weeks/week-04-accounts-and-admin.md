# Week 4: Accounts and admin

Branch: `week-04-accounts-and-admin`, with one branch per step (`week-04/step-NN-<slug>`) · Roadmap: phase 2, second half

## Goal

Finish phase 2:
- nobody can guess one account's password from many addresses (#13)
- users can prove their email address is theirs, and get back in after forgetting a password
- an admin can manage products without touching the database
- sensitive actions leave a record, and the whole app is checked against a known list of risks

## How it works today

- Failed logins are counted per IP address only. An attacker with many addresses can keep guessing one account's password.
- Login answers "Invalid email or password" for both mistakes, but skips the slow password check when the email is unknown. The faster answer can reveal which emails have an account.
- Any email address can be registered, even someone else's.
- A forgotten password can't be reset.
- The `admin` role exists, but no route or script creates an admin, and products can only be changed with `seedProduct.js` or in the database.
- The login and register forms have no `method`. If their script fails to load, the browser puts the email and password in the page address, and from there in the server log.

## Plan

1. **Audit log.** A record in MongoDB of who did what and when: registrations, logins, failed logins, logouts and detected token theft. It comes first, so every later step can write to it. It never holds passwords or tokens.
2. **Account lockout** (fixes #13). After 10 wrong passwords in a row, an account refuses logins for 15 minutes, whatever address they come from. Login takes equally long for known and unknown emails. Also fixes the two forms without a `method`.
3. **Email verification.** The app learns to send email. A new user gets a link that works once and confirms the address.
4. **Password reset.** "Forgot password?" sends a link that works once, for 30 minutes. A new password ends all of the user's logins and lifts a lockout.
5. **Admin product management.** A script makes an existing user an admin. Admins add, edit and delete products through new API routes and pages. Tests also check that no user can reach another user's data.
6. **Security review.** Go through the OWASP Top 10 (the best-known list of web risks) and write down how the app handles each one. Add Dependabot, which reports vulnerable packages on GitHub, rules for handling secrets, and a redirect from HTTP to HTTPS in production.

## Decisions

- **A short lock, not a permanent one.** Anyone who knows an email address can lock its account by typing wrong passwords. With 15 minutes and a reset link, that is a nuisance, not a way to shut someone out. Logins that are already open keep working.
- **The same answers for known and unknown emails** at login and password reset, so neither tells an attacker who has an account. Registration still says "Email already registered", because hiding that would confuse real users more than it protects them.
- **Email through SMTP with `nodemailer`.** Every email provider supports SMTP, so none has to be chosen now. In development, emails are saved as files in a folder that Git ignores, so no account is needed and no link ends up in the log.
- **Unverified users can log in and use the cart.** Placing an order, in week 5, will need a verified address.
- **Links hold a random token, and the database only its hash**, like the refresh token in week 3.
- **The server decides who is an admin, on every request.** Admin pages contain no data themselves; they load it from API routes that check the role. Hiding a link isn't protection.

## Watch out for

- **Parallel guesses.** 50 wrong passwords sent at once must count as 50. The counter needs one atomic update, like the cart in week 1, and a test with parallel requests.
- **Email scanners open links.** Some mail programs visit every link in a message. Opening the page must not use up the token: the user confirms with a button. That also keeps the rule that GET requests change nothing.
- **Tokens in page addresses** can end up in the server log. The link needs a form that isn't sent to the server.
- **Users registered before step 3** have no verified address. They must still be able to log in.
- **Product images** come from any `https:` address, and an admin will now type them. They must be checked like all other input.
- **Changing a price or deleting a product** affects carts that hold it. Deleted products already disappear from carts; both cases need a test.
- **Dependabot opens pull requests** on GitHub by itself once its file is on `main`.

## Not this week

- **Certificates and HTTPS hosting** come with deployment in phase 7. This week only prepares the app.
- **Sending email in the background** with retries comes with the job queue in phase 5.
- **Rate limits for socket events** wait until the server listens to any, probably in phase 6.

## What changed

## What I learned

## Open questions

- Which email provider to use when the app goes live. Nothing this week depends on it.
