// Test-only settings. The real .env is never loaded: app.js doesn't call
// dotenv (server.js does), so tests can't touch the real database.

const path = require("node:path");

// config/index.js requires a MONGO_URI; tests never connect to it; they use
// the in-memory server through TEST_MONGO_URI (tests/helpers/db.js)
process.env.MONGO_URI = "mongodb://127.0.0.1:1/unused-in-tests";
process.env.JWT_SECRET = "test-secret-do-not-use-in-production";
process.env.JWT_EXPIRES_IN = "1h";
// One trusted cross-origin site, so tests can compare allowed vs rejected
process.env.CORS_ORIGINS = "http://allowed.example";
// Emails become files here (tests/helpers/mail.js). Test files run in parallel
// processes, so each process has its own folder.
process.env.MAIL_DIR = path.join(process.env.TEST_MAIL_DIR, String(process.pid));
// Every Supertest request comes from 127.0.0.1, and auth.test.js makes many
// failing requests on purpose. tests/rateLimit.test.js uses small limits.
process.env.RATE_LIMIT_AUTH_MAX = "10000";
process.env.RATE_LIMIT_API_MAX = "10000";
