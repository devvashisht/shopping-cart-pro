// Rate limits per client IP, in a fixed 15-minute window.
//
// - API limiter: every /api request. Stops one client from hogging the
//   server (scrapers, runaway scripts).
// - Auth limiter: /api/auth. Counts failed attempts only, so it stops
//   password guessing without ever blocking a user who logs in correctly.
//   Refreshes are left out: their tokens can't be guessed, and one person's
//   wrong passwords must not log out everyone behind the same IP.
//
// Counts are kept in this process's memory: they reset on restart and
// aren't shared between servers. Phase 5 moves them to Redis.

const { rateLimit } = require("express-rate-limit");

const config = require("../config");

const WINDOW_MS = 15 * 60 * 1000;

function createLimiter({ name, limit, message, ...options }) {
    return rateLimit({
        windowMs: WINDOW_MS,
        limit,
        // Standard RateLimit and RateLimit-Policy headers (IETF draft 8)
        // tell well-behaved clients their quota; Retry-After comes with 429s
        standardHeaders: "draft-8",
        identifier: name,
        legacyHeaders: false,
        // Same { success, message } shape as every other API error
        message: { success: false, message },
        ...options
    });
}

function createApiLimiter({ limit = config.rateLimit.apiMax } = {}) {
    return createLimiter({
        name: "api",
        limit,
        message: "Too many requests. Please slow down."
    });
}

function createAuthLimiter({ limit = config.rateLimit.authMax } = {}) {
    return createLimiter({
        name: "auth",
        limit,
        message: "Too many attempts. Please try again later.",
        // The path below /api/auth, where this is mounted
        skip: (req) => req.path === "/refresh",
        // A response below 400 (a successful login or registration) is
        // un-counted once it's sent
        skipSuccessfulRequests: true
    });
}

module.exports = { createApiLimiter, createAuthLimiter };
