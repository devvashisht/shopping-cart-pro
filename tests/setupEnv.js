
// Test-only settings. The real .env is never loaded: app.js doesn't call
// dotenv (server.js does), so tests can't touch the real database.

process.env.JWT_SECRET = "test-secret-do-not-use-in-production";
process.env.JWT_EXPIRES_IN = "1h";
