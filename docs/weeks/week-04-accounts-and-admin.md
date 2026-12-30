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

### 1. Audit log

- `models/AuditEvent.js`: one document per action, with the user, IP address, request ID and time. MongoDB deletes it after 90 days (**added to the plan**: IP addresses are personal data).
- Recorded: `register`, `login`, `login_failed`, `logout`, `logout_all` and `token_reuse` (a used refresh token came back).
- `utils/audit.js`: `recordEvent` is the only code that writes events. If saving fails, the user's request still succeeds and the server log gets an error.
- A failed login with an unknown email is recorded without the email, because people sometimes type their password there.
- `utils/sessions.js` deletes a session with `findOneAndDelete`, which also tells whose it was. The browser sends two tokens at logout; only the call that really ended the session gets an answer, so there is one event.
- Tests: `tests/audit.test.js` (13), written first; 11 failed on the old code, and the other 2 check what must not be recorded. 374 tests in all.
- **Limits:** there is no page to read the events, and anyone who can write to the database can change them. The extra write per action wasn't measured.

### 2. Account lockout (fixes #13)

- `utils/loginAttempts.js` counts login attempts per email, whatever address they come from. The 11th in a row gets 429 with the time left, even with the right password. The lock ends after 15 minutes, and trying during it doesn't extend it.
- The attempt is counted **before** the slow password check, in one atomic update. With 50 parallel guesses, only 10 passwords are checked.
- Emails that nobody has are counted and locked too, and compared with a hash that belongs to nobody. Login for an unknown email took 15 ms and now takes 521 ms; for a known one, 593 ms before and 535 ms now (medians on one laptop).
- `models/LoginAttempts.js`: the count is stored under a keyed hash of the email, because people sometimes type their password there. MongoDB deletes it when it no longer matters.
- `views/login.ejs`, `views/register.ejs`: `method="post"`. Without `auth.js`, the old forms put the password in the page address and the server log.
- **Added to the plan:** the audit event `account_locked`, and two CORS tests in `tests/security.test.js` that queried products without a database and waited 10 seconds each. They made a full run fail after step 1's merge.
- Tests: `tests/lockout.test.js` (13) and 2 in `tests/pages.test.js`, written first; 10 of the 15 failed on the old code, and the other 5 check what must stay the same. 389 tests in all.
- **Limits:** anyone who knows an email can lock its logins for 15 minutes, again and again. One common password tried on many accounts stays below 10 on each; only the limit per address slows that down.

### 3. Email verification

- `utils/mailer.js` sends email through SMTP with `nodemailer`. Without `SMTP_URL`, each email is saved as a text file in `mail/`, which Git ignores.
- After registering, the user gets a link that works once, for 24 hours. It opens `/verify-email`, where a button confirms the address. Opening the link alone changes nothing, because mail scanners do that too.
- The token is after the `#` in the link, which browsers don't send, so it is in no server log. `models/EmailToken.js` holds only its hash. `findOneAndDelete` makes it work once, also for two requests at the same moment.
- The link's host comes from `APP_URL`, not from the request, and the email contains nothing the user typed.
- If the email can't be sent, registration still succeeds.
- **Added to the plan:** a notice for users who haven't confirmed, with a button for a new link (at most every 5 minutes); `APP_URL`, `SMTP_URL` and `MAIL_FROM` are required in production; the audit event `email_verified`.
- `nodemailer` 11.1.0 was three days old. It was chosen because it refuses malformed addresses that older versions tried to repair, has no dependencies, and `npm audit` finds nothing.
- Tests: `tests/emailVerification.test.js`, `tests/mailer.test.js` (against a small real SMTP server) and `e2e/verify-email.js`. 34 new or changed tests failed first, and the 5 for the mailer couldn't start without the code. 430 tests in all.
- **Limits:** registration waits for the mail server. After confirming on another device, the notice stays until the next login or until its button is pressed. No real email provider was tried.

### 4. Password reset

- "Forgot your password?" on the login page opens `/forgot-password`. The link it sends works once, for 30 minutes, and opens a form on `/reset-password`.
- The answer is the same for every email and is sent **before** the server looks for the user. With a mail server that needs 1.5 s, it took 12.6 ms for known and 12.1 ms for unknown emails (medians of 30 on one laptop).
- A new password ends all of the user's sessions, closes their live connections and lifts a lockout. The user then logs in; the link itself is no login.
- A login with the old password that overlaps the reset is refused: `loginUser` checks after creating its session that the password is still the same.
- `utils/background.js` runs work after the response, and the shutdown waits for it. Tested with the real server: told to stop while sending, it sent the email and exited with 0 after 1.6 s.
- **Added to the plan:** using the link also confirms the address; the two routes don't share the limit for wrong passwords, which would have blocked exactly the users who need them; the audit events `password_reset_requested` and `password_reset`.
- **Fixed on the way:** a page opened from an email went to `/login` when it remembered a user whose login had expired, and lost the link. This also affected `/verify-email` from step 3.
- `hashPassword`, `checkPassword` and `closeSockets` moved out of `authController.js`, because two controllers need them.
- Tests: `tests/passwordReset.test.js` (26), `tests/background.test.js` (2), 11 new cases in four other files, and `e2e/password-reset.js`. 37 failed before the code existed; the 2 for `utils/background.js` were written with it. Nine safeguards were then removed one at a time, and a test noticed each. 469 tests in all.
- **Limits:** a crash while sending loses the email, until a job queue replaces this in phase 5. A user isn't told when the email can't be sent. There is no page to change a password while logged in.

### 5. Admin product management

- `node makeAdmin.js <email>` makes an existing user an admin, and `--remove` a customer again. No API route can do that.
- `POST`, `PATCH` and `DELETE` on `/api/products`, for admins only. The checks run in this order: login (401), role (403), input (400). The role comes from the database on every request, so losing it works at once.
- `/admin/products` lists the products and has one form to add or edit them. The page holds no data itself.
- An edit sends only the changed fields, and the server sets only those, in one atomic update. A form that was open for a while doesn't undo what another admin saved since.
- Images must be full `https://` addresses, prices above 0 with at most 2 decimals, and stock a whole number.
- `tests/access.test.js` lists every API route and who may call it. A new route fails the test until it is on the list. It also checks that sending another user's ID changes nothing.
- **Added to the plan:** `makeAdmin.js` refuses an address that isn't confirmed, because anyone could have registered the owner's address first; the audit events `admin_granted`, `admin_removed`, `product_created`, `product_updated` and `product_deleted`.
- **Fixed on the way:** `middleware/validate.js` replaced the message of a rule about the whole body ("Nothing to change") with "body must be an object".
- Tests: `tests/adminProducts.test.js` (62), `tests/access.test.js` (21), `tests/makeAdmin.test.js` (5), 5 new cases in two other files, and `e2e/admin-products.js`. 73 failed before the code existed, the 5 for the script couldn't start, and one was written with the code. Ten safeguards were then removed one at a time; the tests noticed nine, and the test for the tenth was improved until it did. 562 tests in all.
- **Limits:** the audit log doesn't hold old and new values. An open cart page shows the old price until it is reloaded or the cart changes. If two admins change the same field, the last one wins. A cart can hold more than is left after the stock was lowered, so placing an order in week 5 must check again. There is no image upload.

### 6. Security review

- `docs/security.md` goes through the OWASP Top 10:2025: what the app does about each risk, and what is still open. It also has the rules for secrets and what to do if one leaks.
- `middleware/https.js`: in production, a page opened with http redirects to https. The API and all changes are refused instead, because their passwords and tokens have already travelled unencrypted. The health checks still work without https.
- `.github/dependabot.yml`: weekly pull requests for package updates that are at least 7 days old. It starts working when it is on `main`.
- **Found by the review and fixed:**
  - One registration with a 90 KB email stopped the whole server for 13.3 seconds, because the pattern for emails gets very slow for long input. Emails now have at most 254 characters and names 100. The same request is refused in 39 ms, and another visitor waited 16 ms meanwhile (one run on one laptop).
  - With `smtp://`, the mail login and the reset links were sent readable if the server offered no encryption. In production such an email is now not sent.
  - Production started with an `http://` address for links in emails, and without a proxy. Both now stop the start.
- **Checked, nothing to fix:** `npm audit --omit=dev` finds 0 problems, the signatures of the installed packages are right, and a search of the Git history found no real secrets.
- **Fixed on the way:** a test in `tests/shutdown.test.js` failed once before any change. It noted when the client had read the response, which on a busy computer can be after the server's exit; now it notes when the server sent it.
- Tests: `tests/https.test.js` (14) and 7 new cases in three other files. 17 new or changed tests failed first. Ten safeguards were then removed one at a time; the tests noticed nine, and a test was added for the tenth (a form sent to a page over http). 583 tests in all.
- The browser tests ran on a throwaway database. `cart-concurrency` failed once while another browser test ran beside it, then passed 6 of 6 alone. The cause is an older bug, now #15: a slow answer can overwrite a newer live update.
- **Limits:** no real proxy or certificate was used, only the header a proxy sends. Live connections aren't checked for https. Successful registrations have no limit of their own (#14). Dependabot alerts and secret scanning must be switched on in GitHub's settings.

## What I learned

- **A server log and an audit log answer different questions.** The first says how the app is doing, the second what people did. A shared request ID connects them.
- **Decide what happens when the record can't be saved.** This shop lets the user in and reports the problem. A bank might refuse instead.
- **Delete and learn what was deleted in one step.** `deleteOne` says only how many; `findOneAndDelete` returns the document, and only one of several parallel requests gets it.
- **Count first, then do the slow work.** If 50 guesses are counted after the check, all 50 see a count of 0.
- **Time is an answer too.** The same message after 15 ms and after 593 ms tells an attacker which emails have an account.
- **A lock can be used against its owner**, so it is short and leaves open logins alone.
- **An email from the shop is a message in its name.** An attacker could choose the link's host (through the `Host` header), the text (through their name) or a second recipient (through a comma in the address).
- **Opening a link isn't a decision; pressing a button is.** That is one more reason why GET must change nothing.
- **What comes after `#` stays in the browser**, which makes it the right place for a secret in a link.
- **"All sessions are ended" is true only for a moment.** A slow login that started earlier can finish later, so it has to look again at the end.
- **Protections can work against each other.** The limit for wrong passwords would have refused the person who needed a new one most.
- **Work after the response needs an owner**: someone who logs its errors, and a shutdown that waits for it.
- **A form that stays open is a slow lost update.** Sending only what changed avoids it without locks or version numbers.
- **A default can erase data.** In a zod schema for edits, a missing field with a default gets the default, and overwrites what was saved.
- **The setup step needs a threat model too.** Safe routes don't help if the script that hands out the role trusts an address that anyone can register.
- **Break the code to test the tests.** One test passed with its safeguard removed, because its input was refused for another reason.
- **A slow pattern is a way to switch the server off.** Node runs all requests on one thread, so 13 seconds in one pattern are 13 seconds for everybody. Check the length first.
- **"Checked first" isn't "stops there".** zod reports every broken rule, so it ran the slow pattern even after the length check had failed. It needs `abort: true`.
- **"Encrypted if possible" isn't encrypted.** Whoever sits in between can make it impossible. The sender has to insist.
- **A redirect can hide a mistake.** Sending a password over http and being redirected works, so nobody notices that it was readable.
- **A review needs experiments.** The slow pattern looked harmless in the code; only measuring showed the 13 seconds.

## Open questions

- Which email provider to use when the app goes live. Nothing this week depends on it.
