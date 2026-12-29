// Limits password guesses per email, whatever IP address they come from. (The
// limit per address is in middleware/rateLimit.js.)
//
// The lock is short, because anyone who knows an email can cause it. Logins
// that are already open aren't affected.

const crypto = require("node:crypto");

const config = require("../config");
const LoginAttempts = require("../models/LoginAttempts");

const MAX_ATTEMPTS = 10;
const LOCK_MS = 15 * 60 * 1000;

// Keyed, so that a stolen database doesn't allow guessing what was typed
const keyFor = (email) =>
    crypto.createHmac("sha256", config.jwt.secret).update(`login-attempts:${email}`).digest("hex");

// Counts the attempt BEFORE the password is checked. That check is slow, so
// counting afterwards would let many parallel guesses through together.
//
// Returns { allowed, last, retryAfterSeconds }. last: if this one is wrong
// too, the email is locked.
async function startAttempt(email) {
    const now = new Date();
    const running = { $gt: ["$expiresAt", now] };
    const locked = { $and: [running, { $gte: ["$count", MAX_ATTEMPTS] }] };

    // One update, so parallel attempts each get their own number. An attempt
    // during the lock doesn't move its end.
    const { count, expiresAt } = await LoginAttempts.findOneAndUpdate(
        { _id: keyFor(email) },
        [
            {
                $set: {
                    count: { $cond: [running, { $add: ["$count", 1] }, 1] },
                    expiresAt: {
                        $cond: [locked, "$expiresAt", new Date(now.getTime() + LOCK_MS)]
                    }
                }
            }
        ],
        { upsert: true, returnDocument: "after", updatePipeline: true }
    ).lean();

    return {
        allowed: count <= MAX_ATTEMPTS,
        last: count === MAX_ATTEMPTS,
        retryAfterSeconds: Math.max(1, Math.ceil((expiresAt - now) / 1000))
    };
}

// The password was right: start again from zero
async function clearAttempts(email) {
    await LoginAttempts.deleteOne({ _id: keyFor(email) });
}

module.exports = { startAttempt, clearAttempts };
