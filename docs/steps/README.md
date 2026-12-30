# Step explainers

Each step of a week is built on its own branch and has an HTML page explaining what was expected and what was delivered, what changed, how it works and why it's useful. Open a page in a browser, or follow its artifact link.

## Branches and tags

- **Week branch:** `week-NN-<topic>` collects the week's steps and is merged into `main` at the end of the week (tag `week-NN`).
- **Step branch:** `week-NN/step-NN-<slug>` holds one step's commits, and is merged into the week branch with `--no-ff`. Step branches are kept and pushed, never deleted.
- **Tag:** `week-NN-step-NN` marks the step's last code commit.
- **Branch README:** on GitHub, each step branch and finished week branch opens with a README about that change only. It is one commit after the tag and is never merged, so `main` keeps the README for the whole project.

To see what one step changed:
- `git log --oneline week-01-step-04..week-01/step-05-atomic-cart` lists its commits.
- `git diff week-01-step-04 week-01-step-05` shows its changes.
- On GitHub, compare the previous step's tag with the step branch.

Week 1 was built on the week branch alone. Its step branches were created afterwards, at each step's tagged commit. The pages for steps 1-4 were also written afterwards, so they're on the week branch but not on those step branches. From week 2 on, each step's branch holds its code and its page together.

The pages are written with the `step-explainer` skill in `.claude/skills/`.

| Week | Step | Title | Page | Branch | Tag | Fixes | Artifact |
|------|------|-------|------|--------|-----|-------|----------|
| 1 | 1 | Env validation and config module | [step-01-config.html](week-01/step-01-config.html) | `week-01/step-01-config` | `week-01-step-01` | | [link](https://claude.ai/artifact/W9cMvsWK1RneZVzm8ZbKbC) |
| 1 | 2 | Structured logging with request IDs | [step-02-logging.html](week-01/step-02-logging.html) | `week-01/step-02-logging` | `week-01-step-02` | | [link](https://claude.ai/artifact/6QFLXhCQoNNSSdDwq793Ht) |
| 1 | 3 | Security headers and restricted CORS | [step-03-security-headers.html](week-01/step-03-security-headers.html) | `week-01/step-03-security-headers` | `week-01-step-03` | #9 | [link](https://claude.ai/artifact/MpY18YgUzTjJWRdQgStsyW) |
| 1 | 4 | Rate limiting | [step-04-rate-limiting.html](week-01/step-04-rate-limiting.html) | `week-01/step-04-rate-limiting` | `week-01-step-04` | #8 | [link](https://claude.ai/artifact/5uPf525b7JpGPbzzQTquk7) |
| 1 | 5 | Atomic cart updates and concurrency tests | [step-05-atomic-cart.html](week-01/step-05-atomic-cart.html) | `week-01/step-05-atomic-cart` | `week-01-step-05` | #2, #3 | [link](https://claude.ai/artifact/GumijJjFtYBNjSPkYWWvve) |
| 1 | 6 | Graceful shutdown and health checks | [step-06-graceful-shutdown.html](week-01/step-06-graceful-shutdown.html) | `week-01/step-06-graceful-shutdown` | `week-01-step-06` | #11 | [link](https://claude.ai/artifact/PkykhiBCNfKNpYe31FqXaF) |
| 2 | 1 | ESLint and Prettier | [step-01-lint-format.html](week-02/step-01-lint-format.html) | `week-02/step-01-lint-format` | `week-02-step-01` | | [link](https://claude.ai/artifact/DZbayz6aDxkDpBsreGYx6X) |
| 2 | 2 | NoSQL operator injection | [step-02-nosql-injection.html](week-02/step-02-nosql-injection.html) | `week-02/step-02-nosql-injection` | `week-02-step-02` | | [link](https://claude.ai/artifact/Xk9ZTJ5k9yXvFtcokx11kS) |
| 2 | 3 | Schema validation on every route | [step-03-schema-validation.html](week-02/step-03-schema-validation.html) | `week-02/step-03-schema-validation` | `week-02-step-03` | | [link](https://claude.ai/artifact/WAQpvLA3xvJ8kYbJFwczFn) |
| 2 | 4 | Compression and browser caching | [step-04-compression-caching.html](week-02/step-04-compression-caching.html) | `week-02/step-04-compression-caching` | `week-02-step-04` | | [link](https://claude.ai/artifact/7zawegzy4H5r2tgbz9Emgc) |
| 2 | 5 | Testing live updates with real sockets | [step-05-socket-tests.html](week-02/step-05-socket-tests.html) | `week-02/step-05-socket-tests` | `week-02-step-05` | | [link](https://claude.ai/artifact/TsuhyX75seFNRrzhz7k995) |
| 3 | 1 | Package updates | [step-01-package-updates.html](week-03/step-01-package-updates.html) | `week-03/step-01-package-updates` | `week-03-step-01` | | [link](https://claude.ai/artifact/Nosemtoc3uTXDc7gcnFSVs) |
| 3 | 2 | Login token in an httpOnly cookie | [step-02-httponly-cookie.html](week-03/step-02-httponly-cookie.html) | `week-03/step-02-httponly-cookie` | `week-03-step-02` | #6 | [link](https://claude.ai/artifact/GhryQofo7SgqQ6My1dswk5) |
| 3 | 3 | CSRF protection | [step-03-csrf.html](week-03/step-03-csrf.html) | `week-03/step-03-csrf` | `week-03-step-03` | | [link](https://claude.ai/artifact/MYgCxZHueQXMyUkfi7dtcr) |
| 3 | 4 | Short access token, rotating refresh token | [step-04-refresh-token.html](week-03/step-04-refresh-token.html) | `week-03/step-04-refresh-token` | `week-03-step-04` | | [link](https://claude.ai/artifact/1JnZPUCNkSZxMTaeS59YRx) |
| 3 | 5 | Real logout, on one device or all | [step-05-real-logout.html](week-03/step-05-real-logout.html) | `week-03/step-05-real-logout` | `week-03-step-05` | #7 | [link](https://claude.ai/artifact/XtwmXtkRm9LYbkjprei5rv) |
| 3 | 6 | Live connections end with the login | [step-06-socket-expiry.html](week-03/step-06-socket-expiry.html) | `week-03/step-06-socket-expiry` | `week-03-step-06` | #5 | [link](https://claude.ai/artifact/VPi37mGQPAAx6Q9MCZgkWW) |
| 4 | 1 | Audit log | [step-01-audit-log.html](week-04/step-01-audit-log.html) | `week-04/step-01-audit-log` | `week-04-step-01` | | [link](https://claude.ai/artifact/GSSY9SJb1cs6A1QQUs3ozJ) |
| 4 | 2 | Account lockout | [step-02-account-lockout.html](week-04/step-02-account-lockout.html) | `week-04/step-02-account-lockout` | `week-04-step-02` | #13 | [link](https://claude.ai/artifact/61xoK354tmDsSUyMq6PZaH) |
| 4 | 3 | Email verification | [step-03-email-verification.html](week-04/step-03-email-verification.html) | `week-04/step-03-email-verification` | `week-04-step-03` | | [link](https://claude.ai/artifact/5YBjfVwmAAeT6pWzxRYYSU) |
| 4 | 4 | Password reset | [step-04-password-reset.html](week-04/step-04-password-reset.html) | `week-04/step-04-password-reset` | `week-04-step-04` | | [link](https://claude.ai/artifact/47MfJFfEzYVVvTVugtaqgE) |
| 4 | 5 | Admin product management | [step-05-admin-products.html](week-04/step-05-admin-products.html) | `week-04/step-05-admin-products` | `week-04-step-05` | | [link](https://claude.ai/artifact/LckXGXBELDUFnUkBZNBy9T) |
| 4 | 6 | Security review | [step-06-security-review.html](week-04/step-06-security-review.html) | `week-04/step-06-security-review` | `week-04-step-06` | | [link](https://claude.ai/artifact/P5tfjjMHxz2xQD6tXuvMTc) |
