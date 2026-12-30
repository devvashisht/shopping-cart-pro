# Roadmap: from learning app to production-ready distributed system

This repo starts as a copy of `nodejsBasic/shopping-cart` (tag `baseline`). That folder stays untouched as the reference.
Each week adds one topic. Tick items off here as they are done, and record what was learned in `docs/weeks/`.

## How we work

- One branch per week: `week-NN-<topic>` (e.g. `week-01-production-basics`), created from `main`.
- One branch per step inside it: `week-NN/step-NN-<slug>`, merged into the week branch with `--no-ff`, tagged `week-NN-step-NN`, pushed and kept. Each step has an explainer page in `docs/steps/` (see `docs/steps/README.md`).
- Each week gets a notes file: `docs/weeks/week-NN-<topic>.md` with goal, what changed, what was learned, open questions.
- At the end of the week: tests pass, merge into `main`, tag `week-NN`.
- At the end of each phase, tag `phase-N` so any stage can be checked out later (`git checkout phase-3`).
- **New repositories:** this repo stays the monolith through phase 8. In phase 9 services are split into their own repos
  (`shopping-cart-auth`, `shopping-cart-orders`, …), or a monorepo, decided then.
- Start each session by reading this file and the latest `docs/weeks/` note.

## Known problems in the baseline (fixing them is the curriculum)

| # | Problem | Where | Phase |
|---|---------|-------|-------|
| 1 | `io.to("user:id")` only reaches sockets on the same Node process; breaks with 2+ servers | `controllers/cartController.js` `emitCartUpdate` | 5 |
| 2 | ~~Read-modify-save on the cart: two concurrent requests can lose an update~~ fixed in week 1 | `addToCart`, `updateCartQuantity` | 1 |
| 3 | ~~First add, double-clicked: both create a `Cart`, second hits the unique index → 500~~ fixed in week 1 | `addToCart` | 1 |
| 4 | Stock is checked but never reserved or decremented | cart, future checkout | 3 |
| 5 | ~~A socket stays connected after its JWT expires (checked only at handshake)~~ fixed in week 3 | `socket.js` | 2 |
| 6 | ~~JWT in `localStorage` can be stolen by XSS~~ fixed in week 3 | `public/js/auth.js` | 2 |
| 7 | ~~Logout doesn't invalidate the token~~ fixed in week 3 | `public/js/logout.js` | 2 |
| 8 | ~~No rate limit on login (brute force)~~ fixed in week 1 | `routes/authRoutes.js` | 1 |
| 9 | ~~Socket.IO CORS allows any origin (`*`)~~ fixed in week 1 | `socket.js` | 1 |
| 10 | `GET /api/products` returns everything, no pagination | `controllers/productController.js` | 3 |
| 11 | ~~No graceful shutdown: deploys cut off requests and sockets~~ fixed in week 1 | `server.js` | 1 |
| 12 | Rate-limit counters live in each process's memory: reset on restart, and N servers allow N× the attempts | `middleware/rateLimit.js` | 5 |
| 13 | ~~Auth limit is per IP only: many IPs (a botnet) can still guess one account's password~~ fixed in week 4 | `middleware/rateLimit.js` | 2 |
| 14 | Successful registrations have no limit of their own, and each sends an email: the shop could be used to write to hundreds of strangers | `middleware/rateLimit.js` | 2 |
| 15 | The answer to a tab's own click can arrive after a newer live update and overwrite it: the cart page then shows an old quantity until it is reloaded | `public/js/cart.js` | 6 |

## Phase 1: Production basics on one server (weeks 1–2)

- [x] Validate env at startup (`zod` / `envalid`), config per environment
- [x] Structured logging (`pino`, `pino-http`) with a request ID per request
- [x] Security headers with `helmet`, including CSP
- [x] Restrict CORS for Express and Socket.IO (fixes #9)
- [x] Rate limiting with `express-rate-limit`, strict on `/api/auth/*` (fixes #8)
- [x] Schema validation per route (`zod` / `joi`), NoSQL operator injection
- [x] Atomic cart updates with `findOneAndUpdate` / `$inc` / upsert (fixes #2, #3) + a concurrency test
- [x] Graceful shutdown on `SIGTERM` (fixes #11)
- [x] `/health/live` vs `/health/ready`
- [x] `compression`, `Cache-Control` for static files
- [x] ESLint + Prettier (TypeScript later, optional)

## Phase 2: Security in depth (weeks 3–4)

- [x] Short-lived access token + rotating refresh token in an `httpOnly` `Secure` `SameSite` cookie (fixes #6)
- [x] CSRF protection once cookies are used
- [x] Server-side sessions in MongoDB, revocable at once; real logout (fixes #7)
- [x] Lockout after failed logins, per email (fixes #13)
- [x] Email verification with one-time tokens
- [x] Password reset with one-time tokens
- [x] Admin product CRUD with role checks; ownership checks
- [x] Socket token expiry: re-check or disconnect when the token expires (fixes #5)
- [ ] Rate-limit socket events, once the server listens to any
- [x] `npm audit`, Dependabot, secrets handling, HTTPS (certificates come with deployment in phase 7)
- [x] Map the app against the OWASP Top 10 (`docs/security.md`)
- [ ] A limit for successful registrations, before going live (#14)
- [x] Audit log for sensitive actions

## Phase 3: Correct business logic and data (weeks 5–8)

- [ ] `Order` model with price snapshot, order state machine
- [ ] Atomic stock decrement: `updateOne({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })` (fixes #4)
- [ ] MongoDB replica set + transactions for order + stock
- [ ] Payments in test mode (Razorpay / Stripe), signed webhooks, idempotency keys
- [ ] Indexes and `explain()`, text search
- [ ] Pagination: skip/limit, then cursor-based (fixes #10)
- [ ] Data migrations (`migrate-mongo`), soft deletes

## Phase 4: Performance (weeks 7–8, alongside phase 3)

- [ ] Load test baseline with `k6` / `autocannon`; profile with `clinic.js` / `--inspect`
- [ ] Redis cache for products, cache invalidation, `ETag`
- [ ] `.lean()`, field selection, pool size, avoid N+1
- [ ] Event loop lag, bcrypt blocking, worker threads
- [ ] CDN / image optimisation, frontend bundling

## Phase 5: Horizontal scaling and load balancing (weeks 9–10)

- [ ] Experiment: two instances on 3000 and 3001, show live updates break (#1)
- [ ] Socket.IO `@socket.io/redis-adapter` (fixes #1) + sticky sessions
- [ ] Move session checks from MongoDB to Redis
- [ ] Rate limits in Redis (`rate-limit-redis`) so all instances share one count (fixes #12)
- [ ] Nginx load balancer: round-robin, least-conn, ip-hash, TLS termination
- [ ] PM2 cluster / Node `cluster`
- [ ] MongoDB replica set read preference and write concern; sharding concepts
- [ ] Background jobs with BullMQ (emails, order processing, retries with backoff)
- [ ] Redis fundamentals: structures, pub/sub, TTL, eviction

## Phase 6: Live updates in depth (weeks 9–11, alongside phase 5)

- [ ] Reconnect and resync, sequence numbers (fixes #15), missed-event replay
- [ ] Acknowledgements, delivery guarantees
- [ ] Presence ("3 people viewing this") with Redis sets + TTL
- [ ] Live stock broadcast with throttling and batching
- [ ] WebSocket vs SSE vs long polling
- [ ] Connection scaling: file descriptors, heartbeats, dedicated socket gateway

## Phase 7: DevOps and deployment (weeks 11–12)

- [ ] Multi-stage Dockerfile; docker-compose with app ×3, Mongo replica set, Redis, Nginx
- [ ] GitHub Actions: lint, test, audit, build, deploy
- [ ] Deploy to Render / Railway / Fly.io, then AWS (ECS or EC2 + ALB)
- [ ] Zero-downtime deploys (rolling, blue-green); a drain delay before closing (keep serving while `/health/ready` reports 503, or a Kubernetes `preStop` sleep) so the load balancer notices first
- [ ] Kubernetes: Deployments, Services, Ingress, probes, HPA, ConfigMaps, Secrets
- [ ] Backups and restore drills, RPO and RTO
- [ ] Terraform (optional)

## Phase 8: Observability (weeks 13–14)

- [ ] Centralised logs (Loki / ELK)
- [ ] Metrics: `prom-client` → Prometheus → Grafana (rate, errors, p50/p95/p99, event-loop lag, sockets, queue depth, cache hits)
- [ ] Tracing with OpenTelemetry → Jaeger / Tempo
- [ ] Sentry for server and browser
- [ ] SLOs, symptom-based alerts, runbooks

## Phase 9: Distributed architecture (weeks 15–24, new repos)

- [ ] Modular monolith first: clear module boundaries inside this repo
- [ ] Split services: Auth, Catalog, Cart, Order, Payment, Notification
- [ ] REST vs gRPC, API gateway, service-to-service auth
- [ ] Message broker: RabbitMQ, then Kafka; events like `OrderPlaced`
- [ ] Outbox pattern; idempotent consumers; dead-letter queues
- [ ] Saga for order → payment → stock with compensating actions
- [ ] Timeouts, retries with jitter, circuit breakers, bulkheads
- [ ] Theory: CAP / PACELC, consistency models, CQRS, event sourcing, consistent hashing, distributed locks
- [ ] API versioning, OpenAPI docs, per-client rate limits

## Testing (every phase)

- [x] Unit + integration (Jest + Supertest, in-memory MongoDB)
- [x] E2E (Playwright, live cart across tabs)
- [x] Concurrency tests (50 parallel add-to-cart, assert stock and quantity)
- [x] Socket tests with `socket.io-client` in Jest
- [ ] Load tests in CI
- [ ] Contract tests between services (phase 9)
- [ ] Security scan (OWASP ZAP)
- [ ] Chaos: kill a container mid-request
